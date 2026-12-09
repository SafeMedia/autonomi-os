
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::body::Body;
use axum::extract::{Path as UrlPath, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Serialize;
use tokio::sync::{Mutex, RwLock};
use tower::ServiceExt;
use tower_http::services::ServeDir;
use tracing::warn;

use crate::config::{GATEWAY_RANGE_BYTES, HELPER_NAME, HELPER_VERSION, PART_WAIT_SECS};
use crate::manifest::platform_id;
use crate::network::{parse_address, Net, NetState};
use crate::release::{Downloader, ReleaseDir, ReleaseStatus, Source};
use crate::paths::Home;

const PROGRESS_PAGE: &str = include_str!("progress.html");

pub enum Mode {
    Release,
    Folder(PathBuf),
}

#[derive(Clone, Debug, Serialize)]
pub struct Start {
    pub state: &'static str,
    pub kept: String,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct HelperUpdate {
    pub state: String,
    pub version: Option<String>,
    pub message: Option<String>,
}

pub struct App {
    pub home: Home,
    pub port: u16,
    pub net: Arc<Net>,
    pub source: Arc<Source>,
    pub mode: Mode,
    pub primary: RwLock<Option<Arc<Downloader>>>,
    pub pending: RwLock<Option<Arc<Downloader>>>,
    pub previous: RwLock<Vec<Arc<ReleaseDir>>>,
    pub start: RwLock<Option<Start>>,
    pub switch: Mutex<()>,
    pub helper_update: RwLock<HelperUpdate>,
    pub message: RwLock<Option<String>>,
    pub secret: String,
    pub started: Instant,
    pub trusted: Vec<String>,
    pub self_update: bool,
    pub check_now: tokio::sync::Notify,
}

impl App {
    pub async fn earlier_root(&self, relative: &str) -> Option<(PathBuf, String)> {
        let served = self.primary.read().await.as_ref().map(|d| d.release.dir.clone());
        self.previous
            .read()
            .await
            .iter()
            .filter(|release| Some(&release.dir) != served.as_ref())
            .map(|release| (release.root(), release.manifest.version.clone()))
            .find(|(root, _)| has_path(root, relative))
    }
}

#[derive(Serialize)]
struct Status {
    name: &'static str,
    helper: &'static str,
    platform: &'static str,
    port: u16,
    source: &'static str,
    network: NetState,
    network_error: Option<String>,
    uptime_secs: u64,
    release: Option<ReleaseStatus>,
    update: Option<ReleaseStatus>,
    start: Option<Start>,
    previous: Vec<String>,
    helper_update: HelperUpdate,
    message: Option<String>,
}

pub fn router(app: Arc<App>) -> Router {
    Router::new()
        .route("/__helper/status", get(status))
        .route("/__helper/progress", get(progress_page))
        .route("/__helper/update", post(update_now))
        .route("/__autonomi/data/{address}", get(data))
        .route("/__autonomi/pointer/{address}", get(pointer))
        .route("/__autonomi/resolve/{address}", get(resolve))
        .fallback(static_files)
        .layer(middleware::from_fn_with_state(Arc::clone(&app), guard))
        .with_state(app)
}

fn host_name(host: &str) -> String {
    let host = host.trim().to_ascii_lowercase();
    if let Some(rest) = host.strip_prefix('[') {
        return rest.split(']').next().unwrap_or("").to_string();
    }
    match host.rsplit_once(':') {
        Some((name, port)) if !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()) => name.to_string(),
        _ => host,
    }
}

fn is_loopback_name(name: &str) -> bool {
    matches!(name, "127.0.0.1" | "localhost" | "::1")
}

async fn guard(State(app): State<Arc<App>>, request: Request, next: Next) -> Response {
    let host = request
        .headers()
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or("")
        .to_string();
    let name = host_name(&host);
    if !is_loopback_name(&name) {
        return (
            StatusCode::MISDIRECTED_REQUEST,
            "Autonomi OS answers on http://127.0.0.1 only.\n",
        )
            .into_response();
    }
    let path = request.uri().path().to_string();
    if name != "127.0.0.1" && request.method() == Method::GET && !path.starts_with("/__") {
        let rest = request.uri().path_and_query().map(|p| p.as_str()).unwrap_or("/");
        return Redirect::temporary(&format!("http://127.0.0.1:{}{rest}", app.port)).into_response();
    }
    if path.starts_with("/__") {
        if let Some(origin) = request.headers().get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            let origin_host = origin.strip_prefix("http://").map(host_name).unwrap_or_default();
            if origin != "null" && !is_loopback_name(&origin_host) {
                return (StatusCode::FORBIDDEN, "Only Autonomi OS may use the helper.\n").into_response();
            }
        }
    }
    next.run(request).await
}

fn os_headers(response: &mut Response) {
    let headers = response.headers_mut();
    headers.insert("cross-origin-opener-policy", HeaderValue::from_static("same-origin"));
    headers.insert("cross-origin-embedder-policy", HeaderValue::from_static("credentialless"));
}

pub async fn status_of(app: &App) -> impl Serialize {
    let primary = app.primary.read().await.clone();
    let pending = app.pending.read().await.clone();
    Status {
        name: HELPER_NAME,
        helper: HELPER_VERSION,
        platform: platform_id(),
        port: app.port,
        source: app.source.label(),
        network: app.net.state().await,
        network_error: app.net.last_error().await,
        uptime_secs: app.started.elapsed().as_secs(),
        release: match primary {
            Some(d) => Some(d.status().await),
            None => None,
        },
        update: match pending {
            Some(d) => Some(d.status().await),
            None => None,
        },
        start: app.start.read().await.clone(),
        previous: app.previous.read().await.iter().map(|r| r.manifest.version.clone()).collect(),
        helper_update: app.helper_update.read().await.clone(),
        message: app.message.read().await.clone(),
    }
}

async fn status(State(app): State<Arc<App>>) -> Response {
    let mut response = Json(status_of(&app).await).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn progress_response() -> Response {
    let mut response = (
        [(header::CONTENT_TYPE, "text/html; charset=utf-8"), (header::CACHE_CONTROL, "no-store")],
        PROGRESS_PAGE,
    )
        .into_response();
    os_headers(&mut response);
    response
}

async fn progress_page() -> Response {
    progress_response()
}

async fn update_now(State(app): State<Arc<App>>, headers: HeaderMap) -> Response {
    let given = headers.get("x-autonomi-os-secret").and_then(|v| v.to_str().ok()).unwrap_or("");
    if given.is_empty() || given != app.secret {
        return (StatusCode::FORBIDDEN, "The secret is wrong.\n").into_response();
    }
    app.check_now.notify_one();
    (StatusCode::ACCEPTED, "Checking for releases.\n").into_response()
}

fn wants_html(request: &Request) -> bool {
    request
        .headers()
        .get(header::ACCEPT)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|accept| accept.contains("text/html"))
}

fn not_ready(request: &Request, part: Option<&str>) -> Response {
    if wants_html(request) && part.is_none() {
        return progress_response();
    }
    let mut response = (
        StatusCode::SERVICE_UNAVAILABLE,
        [(header::RETRY_AFTER, "5"), (header::CACHE_CONTROL, "no-store")],
        "This part of Autonomi OS is still downloading.\n",
    )
        .into_response();
    if let Some(part) = part {
        if let Ok(value) = HeaderValue::from_str(part) {
            response.headers_mut().insert("x-autonomi-os-part", value);
        }
    }
    response
}

fn is_entry(relative: &str) -> bool {
    relative.is_empty() || relative == "index.html"
}

fn has_path(root: &Path, relative: &str) -> bool {
    let mut path = root.to_path_buf();
    for piece in relative.split('/').filter(|piece| !piece.is_empty()) {
        let mut components = Path::new(piece).components();
        match (components.next(), components.next()) {
            (Some(Component::Normal(_)), None) => path.push(piece),
            _ => return false,
        }
    }
    if relative.is_empty() || relative.ends_with('/') {
        path.join("index.html").is_file()
    } else {
        path.exists()
    }
}

async fn static_files(State(app): State<Arc<App>>, request: Request) -> Response {
    let raw = request.uri().path().to_string();
    let decoded = percent_encoding::percent_decode_str(&raw).decode_utf8_lossy().into_owned();
    if decoded.contains('\0') || decoded.split('/').any(|s| s == "..") {
        return (StatusCode::BAD_REQUEST, "Not a path of the OS.\n").into_response();
    }
    let relative = decoded.trim_start_matches('/').to_string();
    let (root, version) = match &app.mode {
        Mode::Folder(root) => (root.clone(), None),
        Mode::Release => {
            let primary = app.primary.read().await.clone();
            let Some(downloader) = primary.filter(|d| d.release.essential_ready()) else {
                if !(is_entry(&relative) && wants_html(&request)) {
                    if let Some((root, version)) = app.earlier_root(&relative).await {
                        return serve_from(&root, &relative, Some(&version), request).await;
                    }
                }
                return not_ready(&request, None);
            };
            let pack = relative.strip_prefix("packs/").and_then(|file| downloader.release.is_pack(file));
            if let Some(item) = pack {
                if !downloader.release.pack_done(&item) {
                    downloader.prioritize_pack(&item.file).await;
                    if !downloader.wait_for_pack(&item, Duration::from_secs(PART_WAIT_SECS)).await {
                        return not_ready(&request, Some(&format!("pack {}", item.id)));
                    }
                }
            } else if let Some(part) = downloader.release.part_for(&relative).cloned() {
                if !downloader.release.part_done(&part.name) {
                    downloader.prioritize_part(&part.name).await;
                    if !downloader.wait_for_part(&part.name, Duration::from_secs(PART_WAIT_SECS)).await {
                        return not_ready(&request, Some(&part.name));
                    }
                }
            }
            let root = downloader.release.root();
            if !has_path(&root, &relative) {
                if let Some((earlier, version)) = app.earlier_root(&relative).await {
                    return serve_from(&earlier, &relative, Some(&version), request).await;
                }
            }
            (root, Some(downloader.release.manifest.version.clone()))
        }
    };
    serve_from(&root, &relative, version.as_deref(), request).await
}

async fn serve_from(root: &Path, relative: &str, release: Option<&str>, request: Request) -> Response {
    let service = ServeDir::new(root);
    let mut response = match service.oneshot(request).await {
        Ok(response) => response.map(Body::new),
        Err(error) => {
            warn!("serving {relative}: {error}");
            return (StatusCode::INTERNAL_SERVER_ERROR, "The file could not be read.\n").into_response();
        }
    };
    if response.status() == StatusCode::NOT_FOUND {
        let page = root.join("404.html");
        if let Ok(html) = tokio::fs::read(&page).await {
            response = (StatusCode::NOT_FOUND, [(header::CONTENT_TYPE, "text/html; charset=utf-8")], html).into_response();
        }
    }
    let lower = relative.to_ascii_lowercase();
    let content_type = if lower.ends_with(".mjs") || lower.ends_with(".cjs") || lower.ends_with(".js") {
        Some("text/javascript; charset=utf-8")
    } else if lower.ends_with(".wasm") {
        Some("application/wasm")
    } else if lower.ends_with(".json") {
        Some("application/json; charset=utf-8")
    } else {
        None
    };
    if let Some(value) = content_type {
        if response.status().is_success() {
            response
                .headers_mut()
                .insert(header::CONTENT_TYPE, HeaderValue::from_static(value));
        }
    }
    let cache = if lower.starts_with("_next/static/") { "public, max-age=31536000, immutable" } else { "no-cache" };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    if let Some(value) = release.and_then(|r| HeaderValue::from_str(r).ok()) {
        response.headers_mut().insert("x-autonomi-os-release", value);
    }
    os_headers(&mut response);
    response
}


fn served_type(asked: Option<&str>) -> Option<String> {
    let asked = asked?.trim().to_ascii_lowercase();
    let safe = ["video/", "audio/", "image/", "font/"]
        .iter()
        .any(|prefix| asked.starts_with(prefix))
        || matches!(asked.as_str(), "application/pdf" | "application/zip" | "application/octet-stream");
    let plain = asked.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'.' | b'-' | b'+'));
    (safe && plain && asked.len() <= 80).then_some(asked)
}

fn served_name(asked: Option<&str>) -> Option<String> {
    let asked = asked?.trim();
    let plain = !asked.is_empty()
        && asked.len() <= 200
        && asked.chars().all(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ' | '(' | ')' | '+'));
    plain.then(|| asked.to_string())
}

fn gateway_headers(response: &mut Response, address: &str, content_type: Option<&str>, name: Option<&str>) {
    let headers = response.headers_mut();
    let media = content_type.is_some();
    let content_type = content_type.unwrap_or("application/octet-stream");
    if let Ok(value) = HeaderValue::from_str(content_type) {
        headers.insert(header::CONTENT_TYPE, value);
    }
    headers.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    headers.insert("content-security-policy", HeaderValue::from_static("sandbox"));
    headers.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=31536000, immutable"));
    let disposition = match (media, name) {
        (true, Some(name)) => format!("inline; filename=\"{name}\""),
        (true, None) => "inline".to_string(),
        (false, name) => format!("attachment; filename=\"{}\"", name.unwrap_or(address)),
    };
    if let Ok(value) = HeaderValue::from_str(&disposition) {
        headers.insert(header::CONTENT_DISPOSITION, value);
    }
}

fn parse_range(value: &str, total: u64) -> Option<(u64, u64)> {
    let spec = value.trim().strip_prefix("bytes=")?;
    if spec.contains(',') {
        return None;
    }
    let (start, end) = spec.split_once('-')?;
    let (start, end) = (start.trim(), end.trim());
    if start.is_empty() {
        let suffix: u64 = end.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        return Some((total.saturating_sub(suffix), total));
    }
    let start: u64 = start.parse().ok()?;
    let end: u64 = if end.is_empty() { total } else { end.parse::<u64>().ok()?.saturating_add(1).min(total) };
    (start < total && start < end).then_some((start, end))
}

fn gateway_error(error: anyhow::Error) -> Response {
    let text = format!("{error:#}");
    let status = if text.contains("no public file") || text.contains("not found") {
        StatusCode::NOT_FOUND
    } else if text.contains("took too long") || text.contains("could not be reached") {
        StatusCode::GATEWAY_TIMEOUT
    } else {
        StatusCode::BAD_GATEWAY
    };
    (status, [(header::CACHE_CONTROL, "no-store")], format!("{text}\n")).into_response()
}

async fn data(
    State(app): State<Arc<App>>,
    UrlPath(address): UrlPath<String>,
    method: Method,
    headers: HeaderMap,
    axum::extract::Query(query): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Response {
    let Ok(xor) = parse_address(&address) else {
        return (StatusCode::BAD_REQUEST, "An address is 64 hexadecimal characters.\n").into_response();
    };
    let content_type = served_type(query.get("type").map(String::as_str));
    let name = served_name(query.get("name").map(String::as_str));
    let total = match app.net.size(&xor).await {
        Ok(total) => total,
        Err(error) => return gateway_error(error),
    };
    let range = headers.get(header::RANGE).and_then(|v| v.to_str().ok()).map(|v| parse_range(v, total));
    let (start, end, status) = match range {
        None => (0, total, StatusCode::OK),
        Some(Some((start, end))) => (start, end, StatusCode::PARTIAL_CONTENT),
        Some(None) => {
            let mut response = (StatusCode::RANGE_NOT_SATISFIABLE, "").into_response();
            if let Ok(value) = HeaderValue::from_str(&format!("bytes */{total}")) {
                response.headers_mut().insert(header::CONTENT_RANGE, value);
            }
            return response;
        }
    };
    let length = end - start;
    let body = if method == Method::HEAD || length == 0 {
        Body::empty()
    } else {
        let net = Arc::clone(&app.net);
        let stream = futures::stream::unfold((start, end), move |(pos, end)| {
            let net = Arc::clone(&net);
            async move {
                if pos >= end {
                    return None;
                }
                let want = (end - pos).min(GATEWAY_RANGE_BYTES as u64);
                match net.read_range(&xor, pos, want).await {
                    Ok((bytes, _)) if !bytes.is_empty() => {
                        let next = pos + bytes.len() as u64;
                        Some((Ok::<_, std::io::Error>(bytes), (next, end)))
                    }
                    Ok(_) => None,
                    Err(error) => Some((Err(std::io::Error::other(format!("{error:#}"))), (end, end))),
                }
            }
        });
        Body::from_stream(stream)
    };
    let mut response = Response::new(body);
    *response.status_mut() = status;
    gateway_headers(&mut response, &address, content_type.as_deref(), name.as_deref());
    if let Ok(value) = HeaderValue::from_str(&length.to_string()) {
        response.headers_mut().insert(header::CONTENT_LENGTH, value);
    }
    if status == StatusCode::PARTIAL_CONTENT {
        if let Ok(value) = HeaderValue::from_str(&format!("bytes {start}-{}/{total}", end - 1)) {
            response.headers_mut().insert(header::CONTENT_RANGE, value);
        }
    }
    response
}

async fn resolve(State(app): State<Arc<App>>, UrlPath(address): UrlPath<String>) -> Response {
    let Ok(xor) = parse_address(&address) else {
        return (StatusCode::BAD_REQUEST, "An address is 64 hexadecimal characters.\n").into_response();
    };
    match app.net.resolve(&xor).await {
        Ok(Some(info)) => {
            let mut response = Json(serde_json::json!({
                "address": address,
                "target": info.target,
                "kind": info.kind,
            }))
            .into_response();
            response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            response
        }
        Ok(None) => (
            StatusCode::NOT_FOUND,
            [(header::CACHE_CONTROL, "no-store")],
            Json(serde_json::json!({ "error": "no pointer at this address" })),
        )
            .into_response(),
        Err(error) => gateway_error(error),
    }
}

async fn pointer(State(app): State<Arc<App>>, UrlPath(address): UrlPath<String>) -> Response {
    let Ok(xor) = parse_address(&address) else {
        return (StatusCode::BAD_REQUEST, "An address is 64 hexadecimal characters.\n").into_response();
    };
    match app.net.pointer(&xor).await {
        Ok(Some(info)) => {
            let mut response = Json(serde_json::json!({
                "address": address,
                "counter": info.counter,
                "target": info.target,
                "kind": info.kind,
            }))
            .into_response();
            response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            response
        }
        Ok(None) => (
            StatusCode::NOT_FOUND,
            [(header::CACHE_CONTROL, "no-store")],
            Json(serde_json::json!({ "error": "no pointer at this address" })),
        )
            .into_response(),
        Err(error) => gateway_error(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{app, installed, two_part_release, write, Scratch};
    use http_body_util::BodyExt;

    async fn get(app: &Arc<App>, path: &str, html: bool) -> (StatusCode, Option<String>, String) {
        let mut request = Request::builder().uri(path).header(header::HOST, "127.0.0.1:27156");
        if html {
            request = request.header(header::ACCEPT, "text/html,*/*");
        }
        let response = router(Arc::clone(app)).oneshot(request.body(Body::empty()).unwrap()).await.unwrap();
        let status = response.status();
        let release = response
            .headers()
            .get("x-autonomi-os-release")
            .map(|v| v.to_str().unwrap().to_string());
        let body = response.into_body().collect().await.unwrap().to_bytes();
        (status, release, String::from_utf8_lossy(&body).into_owned())
    }

    #[test]
    fn a_path_is_held_as_the_server_answers_it() {
        let scratch = Scratch::new("has-path");
        let root = scratch.0.join("root");
        write(&root.join("index.html"), b"page");
        write(&root.join("_next/static/a.js"), b"a");
        write(&root.join("Program Files/x/index.html"), b"x");
        assert!(has_path(&root, ""));
        assert!(has_path(&root, "index.html"));
        assert!(has_path(&root, "_next/static/a.js"));
        assert!(has_path(&root, "_next/static"));
        assert!(has_path(&root, "Program Files/x/"));
        assert!(!has_path(&root, "_next/static/"));
        assert!(!has_path(&root, "_next/static/b.js"));
        for outside in ["../index.html", "./index.html", "_next/../index.html"] {
            assert!(!has_path(&root, outside), "{outside}");
        }
    }

    #[tokio::test]
    async fn a_file_only_an_earlier_release_has_is_served_from_it() {
        let scratch = Scratch::new("server-earlier");
        two_part_release(&scratch.0.join("source-1"), "1", 1);
        two_part_release(&scratch.0.join("source-2"), "2", 2);
        let home = scratch.0.join("home");
        let older = installed(&home, &scratch.0.join("source-1")).await;
        let newer = installed(&home, &scratch.0.join("source-2")).await;
        let app = app(&home, Source::Folder { dir: scratch.0.join("source-2") });
        *app.primary.write().await = Some(Downloader::new(newer, Arc::clone(&app.source)));
        *app.previous.write().await = vec![older];

        assert_eq!(get(&app, "/", true).await, (StatusCode::OK, Some("2".into()), "<p>2</p>".into()));
        assert_eq!(get(&app, "/_next/static/2.js", false).await, (StatusCode::OK, Some("2".into()), "2".into()));
        assert_eq!(get(&app, "/_next/static/1.js", false).await, (StatusCode::OK, Some("1".into()), "1".into()));
        let (status, release, body) = get(&app, "/Program%20Files/p.txt", false).await;
        assert_eq!((status, release.as_deref(), body.as_str()), (StatusCode::OK, Some("2"), "program of 2"));
        let (status, release, _) = get(&app, "/_next/static/3.js", false).await;
        assert_eq!((status, release.as_deref()), (StatusCode::NOT_FOUND, Some("2")));
    }

    #[tokio::test]
    async fn while_a_start_decides_the_page_is_the_progress_page_and_the_kept_release_answers_the_rest() {
        let scratch = Scratch::new("server-start");
        two_part_release(&scratch.0.join("source-1"), "1", 1);
        let home = scratch.0.join("home");
        let kept = installed(&home, &scratch.0.join("source-1")).await;
        let app = app(&home, Source::Folder { dir: scratch.0.join("source-1") });
        *app.previous.write().await = vec![kept];

        for page in ["/", "/index.html", "/?app=upload"] {
            let (status, release, body) = get(&app, page, true).await;
            assert_eq!((status, release), (StatusCode::OK, None), "{page}");
            assert!(body.contains("local version"), "{page} is not the progress page");
        }
        assert_eq!(get(&app, "/_next/static/1.js", false).await, (StatusCode::OK, Some("1".into()), "1".into()));
        assert_eq!(get(&app, "/nothing.js", false).await.0, StatusCode::SERVICE_UNAVAILABLE);
    }

    #[test]
    fn host_names() {
        assert_eq!(host_name("127.0.0.1:27156"), "127.0.0.1");
        assert_eq!(host_name("localhost"), "localhost");
        assert_eq!(host_name("[::1]:27156"), "::1");
        assert_eq!(host_name("example.com:80"), "example.com");
    }

    #[test]
    fn ranges() {
        assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 100)));
        assert_eq!(parse_range("bytes=900-", 1000), Some((900, 1000)));
        assert_eq!(parse_range("bytes=-10", 1000), Some((990, 1000)));
        assert_eq!(parse_range("bytes=0-5000", 1000), Some((0, 1000)));
        assert_eq!(parse_range("bytes=1000-", 1000), None);
        assert_eq!(parse_range("bytes=0-1,5-6", 1000), None);
    }
}
