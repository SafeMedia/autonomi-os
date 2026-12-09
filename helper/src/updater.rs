
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use tokio::sync::MutexGuard;
use tracing::{info, warn};

use crate::config::{
    HELPER_POINTER, HELPER_VERSION, MAX_MANIFEST_BYTES, START_CHECK_SECS, START_ESSENTIAL_SECS,
    UPDATE_CHECK_INTERVAL_SECS,
};
use crate::manifest::{self, platform_id, sha256_file, Manifest, KIND_HELPER};
use crate::network::parse_address;
use crate::paths::Home;
use crate::release::{remove_older_releases, Downloader, ReleaseDir, Source};
use crate::server::{App, HelperUpdate, Start};

#[derive(Default, Deserialize, Serialize)]
struct Seen {
    #[serde(default)]
    os: u64,
    #[serde(default)]
    helper: u64,
}

fn load_seen(home: &Home) -> Seen {
    std::fs::read(home.seen_file())
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn save_seen(home: &Home, seen: &Seen) -> Result<()> {
    let tmp = home.root.join("seen.json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(seen)?)?;
    std::fs::rename(tmp, home.seen_file())?;
    Ok(())
}

#[derive(Deserialize)]
struct Install {
    #[serde(default)]
    method: String,
}

fn managed_by(home: &Home) -> Option<String> {
    let method = std::fs::read(home.install_file())
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Install>(&bytes).ok())
        .map(|i| i.method.to_ascii_lowercase())
        .unwrap_or_default();
    let exe = std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    let lower = exe.to_ascii_lowercase();
    if method == "homebrew" || lower.contains("/cellar/") || lower.contains("/homebrew/") {
        return Some("Installed with Homebrew: update with `brew upgrade autonomi-os`.".into());
    }
    if method == "npm" || lower.contains("node_modules") {
        return Some("Installed with npm: update with `npm update -g autonomi-os`.".into());
    }
    if method == "winget" || lower.contains("winget") {
        return Some("Installed with winget: update with `winget upgrade autonomi-os`.".into());
    }
    if method == "scoop" || lower.contains("scoop") {
        return Some("Installed with Scoop: update with `scoop update autonomi-os`.".into());
    }
    if method == "cargo" || lower.contains("/.cargo/bin/") {
        return Some("Installed with cargo: update with `cargo install autonomi-os`.".into());
    }
    None
}

const RETRY_FIRST_SECS: u64 = 60;
const RETRY_LONGEST_SECS: u64 = 30 * 60;

#[derive(Clone, Copy, Debug)]
pub struct StartLimits {
    pub check: Duration,
    pub essentials: Duration,
}

impl Default for StartLimits {
    fn default() -> Self {
        Self {
            check: Duration::from_secs(START_CHECK_SECS),
            essentials: Duration::from_secs(START_ESSENTIAL_SECS),
        }
    }
}

pub async fn run(app: Arc<App>, kept: Option<Arc<ReleaseDir>>, limits: StartLimits) {
    if let Some(kept) = &kept {
        let (home, release, keys) = (app.home.clone(), Arc::clone(kept), app.trusted.clone());
        let _ = tokio::task::spawn_blocking(move || {
            let refs: Vec<&str> = keys.iter().map(String::as_str).collect();
            remove_older_releases(&home, &release, &refs)
        })
        .await;
    }
    let mut kept = kept;
    let mut retry = RETRY_FIRST_SECS;
    loop {
        let mut wait = UPDATE_CHECK_INTERVAL_SECS;
        let checked = match kept.take() {
            Some(kept) => start(&app, kept, limits).await,
            None => check_os(&app).await,
        };
        match checked {
            Ok(()) => retry = RETRY_FIRST_SECS,
            Err(error) => {
                warn!("release check: {error:#}");
                let served = app.primary.read().await.is_some();
                let text = if served {
                    format!("The newest release could not be checked ({error:#}). The copy on this computer runs.")
                } else {
                    format!("Autonomi OS could not be fetched: {error:#}. Trying again in a minute.")
                };
                *app.message.write().await = Some(text);
                if !served {
                    tokio::time::sleep(Duration::from_secs(60)).await;
                    continue;
                }
                wait = retry;
                retry = (retry * 2).min(RETRY_LONGEST_SECS);
            }
        }
        if app.self_update {
            if let Err(error) = check_helper(&app).await {
                warn!("helper update check: {error:#}");
                let mut status = app.helper_update.write().await;
                status.state = "error".into();
                status.message = Some(format!("{error:#}"));
            }
        }
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(wait)) => {}
            _ = app.check_now.notified() => {}
        }
    }
}

struct Offer {
    bytes: Vec<u8>,
    manifest: Manifest,
    signer: String,
}

async fn offered(app: &App) -> Result<Offer> {
    let bytes = app.source.manifest_bytes().await?;
    let trusted: Vec<&str> = app.trusted.iter().map(String::as_str).collect();
    let verified = manifest::verify(&bytes, &trusted)?;
    let offered = verified.manifest;
    if !offered.is_os() {
        bail!("the OS release pointer names a {} manifest", offered.kind);
    }
    let mut seen = load_seen(&app.home);
    if offered.serial < seen.os {
        bail!(
            "the release offered ({}, serial {}) is older than one already seen (serial {}), so it is refused",
            offered.version,
            offered.serial,
            seen.os
        );
    }
    if offered.serial > seen.os {
        seen.os = offered.serial;
        save_seen(&app.home, &seen)?;
    }
    let mut message = None;
    if offered.expired() {
        message = Some("The newest release known is past its date: the helper cannot confirm it is current.".to_string());
    }
    if let Some(min) = &offered.min_helper {
        if let (Ok(needed), Ok(this)) = (semver::Version::parse(min), semver::Version::parse(HELPER_VERSION)) {
            if needed > this {
                message = Some(format!(
                    "Autonomi OS {} needs helper {min}; this is {HELPER_VERSION}. Update the helper.",
                    offered.version
                ));
            }
        }
    }
    *app.message.write().await = message;
    Ok(Offer { bytes, manifest: offered, signer: verified.signer })
}

pub async fn check_os(app: &Arc<App>) -> Result<()> {
    let offer = offered(app).await?;
    take(app, offer).await
}

fn joined(result: Result<Result<Offer>, tokio::task::JoinError>) -> Result<Offer> {
    result.context("the release check stopped")?
}

async fn start(app: &Arc<App>, kept: Arc<ReleaseDir>, limits: StartLimits) -> Result<()> {
    let kept_version = kept.manifest.version.clone();
    let started = Instant::now();
    {
        let _switching = app.switch.lock().await;
        *app.previous.write().await = vec![Arc::clone(&kept)];
        *app.start.write().await = Some(Start { state: "checking", kept: kept_version.clone() });
    }
    info!(
        "looking for a release newer than {kept_version} (for up to {} s) before the OS opens",
        limits.check.as_secs()
    );
    let mut check = tokio::spawn({
        let app = Arc::clone(app);
        async move { offered(&app).await }
    });
    let answer = match tokio::time::timeout(limits.check, &mut check).await {
        Ok(result) => joined(result),
        Err(_) => {
            info!(
                "the release pointer gave no answer in {} s: release {kept_version} opens, and the check goes on",
                limits.check.as_secs()
            );
            serve_kept(app, &kept, &app.switch.lock().await).await;
            return take(app, joined(check.await)?).await;
        }
    };
    let offer = match answer {
        Ok(offer) if offer.manifest.serial > kept.manifest.serial => offer,
        Ok(_) => {
            info!("release {kept_version} is the newest");
            serve_kept(app, &kept, &app.switch.lock().await).await;
            return Ok(());
        }
        Err(error) => {
            serve_kept(app, &kept, &app.switch.lock().await).await;
            return Err(error);
        }
    };
    let version = offer.manifest.version.clone();
    let downloader = match release_dir(app, &offer) {
        Ok(dir) => Downloader::new(Arc::new(dir), Arc::clone(&app.source)),
        Err(error) => {
            serve_kept(app, &kept, &app.switch.lock().await).await;
            return Err(error);
        }
    };
    if !kept.essential_ready() {
        info!("release {version} (signed by {}) is fetched and served as it arrives", offer.signer);
        let _switching = app.switch.lock().await;
        set_current(app, &version);
        app.previous.write().await.clear();
        *app.primary.write().await = Some(Arc::clone(&downloader));
        *app.start.write().await = None;
        spawn_fetch(app, downloader);
        return Ok(());
    }
    info!(
        "release {version} (signed by {}) is newer: its first parts are fetched before the OS opens (for up to {} s)",
        offer.signer,
        limits.essentials.as_secs()
    );
    {
        let _switching = app.switch.lock().await;
        *app.start.write().await = Some(Start { state: "updating", kept: kept_version.clone() });
        *app.primary.write().await = Some(Arc::clone(&downloader));
    }
    spawn_fetch(app, Arc::clone(&downloader));
    let ready = downloader.wait_until_ready(limits.essentials).await;
    let switching = app.switch.lock().await;
    if ready || downloader.release.essential_ready() {
        set_current(app, &version);
        *app.start.write().await = None;
        info!(
            "release {version} opens, {:.1} s after the start; release {kept_version} stays on disk until the next start, for a tab still open on it",
            started.elapsed().as_secs_f64()
        );
        return Ok(());
    }
    info!(
        "release {version}'s first parts took longer than {} s: release {kept_version} opens, and {version} takes its place once complete",
        limits.essentials.as_secs()
    );
    *app.pending.write().await = Some(Arc::clone(&downloader));
    serve_kept(app, &kept, &switching).await;
    *app.message.write().await = Some(format!(
        "Autonomi OS {version} is still downloading, so the copy on this computer ({kept_version}) opened. \
Once {version} is here, reloading the tab opens it."
    ));
    Ok(())
}

async fn serve_kept(app: &Arc<App>, kept: &Arc<ReleaseDir>, _switching: &MutexGuard<'_, ()>) {
    let downloader = Downloader::new(Arc::clone(kept), Arc::clone(&app.source));
    app.previous.write().await.retain(|r| r.dir != kept.dir);
    *app.primary.write().await = Some(Arc::clone(&downloader));
    *app.start.write().await = None;
    if !kept.complete() {
        spawn_fetch(app, downloader);
    }
}

async fn take(app: &Arc<App>, offer: Offer) -> Result<()> {
    let _switching = app.switch.lock().await;
    let version = offer.manifest.version.clone();
    let served = app.primary.read().await.clone();
    if let Some(current) = &served {
        if current.release.manifest.serial >= offer.manifest.serial {
            info!("release {} is the newest", current.release.manifest.version);
            return Ok(());
        }
        if !current.release.complete() {
            info!("release {version} waits until {} is complete", current.release.manifest.version);
            return Ok(());
        }
    }
    if let Some(pending) = app.pending.read().await.clone() {
        if pending.release.manifest.serial >= offer.manifest.serial {
            return Ok(());
        }
        pending.stop();
    }
    let downloader = Downloader::new(Arc::new(release_dir(app, &offer)?), Arc::clone(&app.source));
    if served.is_none() {
        set_current(app, &version);
        *app.primary.write().await = Some(Arc::clone(&downloader));
        info!("release {version} (signed by {}) is fetched and served as it arrives", offer.signer);
    } else {
        *app.pending.write().await = Some(Arc::clone(&downloader));
        info!(
            "release {version} (signed by {}) downloads beside the one served, and takes its place once complete",
            offer.signer
        );
    }
    spawn_fetch(app, downloader);
    Ok(())
}

fn release_dir(app: &App, offer: &Offer) -> Result<ReleaseDir> {
    let trusted: Vec<&str> = app.trusted.iter().map(String::as_str).collect();
    match ReleaseDir::open(&app.home, &offer.manifest.version, &trusted) {
        Ok(dir) if dir.manifest.serial == offer.manifest.serial => Ok(dir),
        _ => ReleaseDir::create(&app.home, &offer.bytes, offer.manifest.clone()),
    }
}

fn set_current(app: &App, version: &str) {
    if let Err(error) = app.home.set_current(version) {
        warn!("release {version} cannot be recorded as the one to open: {error}");
    }
}

fn spawn_fetch(app: &Arc<App>, downloader: Arc<Downloader>) {
    let app = Arc::clone(app);
    tokio::spawn(async move {
        Arc::clone(&downloader).run().await;
        if downloader.release.complete() {
            complete(&app, &downloader).await;
        }
    });
}

async fn complete(app: &Arc<App>, done: &Arc<Downloader>) {
    let _switching = app.switch.lock().await;
    let version = done.release.manifest.version.clone();
    let serial = done.release.manifest.serial;
    let served = app.primary.read().await.clone();
    if let Some(current) = &served {
        if Arc::ptr_eq(current, done) {
            if load_seen(&app.home).os > serial {
                app.check_now.notify_one();
            }
            return;
        }
        if current.release.manifest.serial >= serial {
            return;
        }
    }
    let beside = app.pending.read().await.as_ref().is_some_and(|p| Arc::ptr_eq(p, done));
    if !beside {
        return;
    }
    set_current(app, &version);
    if let Some(old) = &served {
        old.stop();
        let mut previous = app.previous.write().await;
        previous.retain(|r| r.dir != old.release.dir && r.dir != done.release.dir);
        previous.insert(0, Arc::clone(&old.release));
    }
    *app.primary.write().await = Some(Arc::clone(done));
    *app.pending.write().await = None;
    *app.message.write().await = Some(format!("Autonomi OS {version} is ready: reload the tab to open it."));
    info!("release {version} is complete and served from now on: reloading the tab opens it");
}

pub async fn check_helper(app: &Arc<App>) -> Result<()> {
    let Source::Network { net, .. } = &*app.source else {
        return Ok(());
    };
    let set = |state: &str, version: Option<String>, message: Option<String>| {
        let app = Arc::clone(app);
        let state = state.to_string();
        async move {
            *app.helper_update.write().await = HelperUpdate { state, version, message };
        }
    };
    let pointer = parse_address(HELPER_POINTER)?;
    let Some(info) = net.pointer(&pointer).await? else {
        set("none", None, None).await;
        return Ok(());
    };
    if info.kind != "chunk" {
        bail!("the helper release pointer points at a {}, not at a file", info.kind);
    }
    let bytes = net.fetch_bytes(&parse_address(&info.target)?, MAX_MANIFEST_BYTES).await?;
    let trusted: Vec<&str> = app.trusted.iter().map(String::as_str).collect();
    let offered = manifest::verify(&bytes, &trusted)?.manifest;
    if offered.kind != KIND_HELPER {
        bail!("the helper release pointer names a {} manifest", offered.kind);
    }
    let mut seen = load_seen(&app.home);
    if offered.serial < seen.helper {
        bail!("the helper release offered (serial {}) is older than one already seen", offered.serial);
    }
    let Some(build) = offered.build_for(platform_id()) else {
        set("none", Some(offered.version.clone()), Some(format!("no build for {}", platform_id()))).await;
        return Ok(());
    };
    let newer = match (semver::Version::parse(&offered.version), semver::Version::parse(HELPER_VERSION)) {
        (Ok(offered), Ok(this)) => offered > this,
        _ => offered.version != HELPER_VERSION,
    };
    if !newer {
        if offered.serial > seen.helper {
            seen.helper = offered.serial;
            save_seen(&app.home, &seen)?;
        }
        set("current", Some(offered.version.clone()), None).await;
        return Ok(());
    }
    if let Some(hint) = managed_by(&app.home) {
        set("manual", Some(offered.version.clone()), Some(hint)).await;
        return Ok(());
    }
    set("downloading", Some(offered.version.clone()), None).await;
    let dir = app.home.helper_dir().join(&offered.version);
    std::fs::create_dir_all(&dir)?;
    let file_name = build
        .file
        .clone()
        .unwrap_or_else(|| if cfg!(windows) { "autonomi-os.exe".into() } else { "autonomi-os".into() });
    if !crate::paths::is_safe_name(&file_name) {
        bail!("the build's file name is not usable");
    }
    let tmp = dir.join(format!("{file_name}.part"));
    let _ = std::fs::remove_file(&tmp);
    net.download_file(&parse_address(&build.address)?, &tmp, |_, _| {}).await?;
    let checked = tmp.clone();
    let (hash, len) = tokio::task::spawn_blocking(move || sha256_file(&checked)).await??;
    if len != build.size || hash != build.sha256 {
        let _ = std::fs::remove_file(&tmp);
        bail!("the downloaded helper build is not the one the manifest names");
    }
    let path: PathBuf = dir.join(&file_name);
    std::fs::rename(&tmp, &path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755))?;
    }
    let swap = path.clone();
    tokio::task::spawn_blocking(move || self_replace::self_replace(&swap))
        .await?
        .context("the new build could not be put in place")?;
    seen.helper = offered.serial;
    save_seen(&app.home, &seen)?;
    info!("helper {} is in place for the next start", offered.version);
    set(
        "ready",
        Some(offered.version.clone()),
        Some(format!("Autonomi OS helper {} is installed: it runs at the next start.", offered.version)),
    )
    .await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{app, eventually, installed, previous, public_key, served, two_part_release, Scratch};
    use std::fs;

    fn limits(check_ms: u64, essentials_ms: u64) -> StartLimits {
        StartLimits { check: Duration::from_millis(check_ms), essentials: Duration::from_millis(essentials_ms) }
    }

    async fn message(app: &App) -> String {
        app.message.read().await.clone().unwrap_or_default()
    }

    async fn served_becomes(app: &Arc<App>, version: &'static str) {
        eventually(&format!("release {version} is served"), || {
            let app = Arc::clone(app);
            async move { served(&app).await.as_deref() == Some(version) }
        })
        .await;
    }

    async fn kept_and_newer(scratch: &Scratch) -> Arc<ReleaseDir> {
        two_part_release(&scratch.0.join("source-1"), "1", 1);
        two_part_release(&scratch.0.join("source-2"), "2", 2);
        installed(&scratch.0.join("home"), &scratch.0.join("source-1")).await
    }

    #[tokio::test]
    async fn a_start_opens_a_newer_release_once_its_first_parts_are_here() {
        let scratch = Scratch::new("start-newer");
        let kept = kept_and_newer(&scratch).await;
        let app = app(&scratch.0.join("home"), Source::Folder { dir: scratch.0.join("source-2") });

        start(&app, kept, limits(5_000, 5_000)).await.unwrap();
        assert_eq!(served(&app).await.as_deref(), Some("2"));
        assert!(app.primary.read().await.as_ref().unwrap().release.essential_ready());
        assert!(app.start.read().await.is_none());
        assert!(app.pending.read().await.is_none());
        assert_eq!(app.home.current().as_deref(), Some("2"));
        assert_eq!(previous(&app).await, ["1"]);
        let primary = app.primary.read().await.clone().unwrap();
        eventually("release 2 is complete", || {
            let primary = Arc::clone(&primary);
            async move { primary.release.complete() }
        })
        .await;
        assert_eq!(served(&app).await.as_deref(), Some("2"));
    }

    #[tokio::test]
    async fn a_start_opens_the_kept_release_when_it_is_the_newest() {
        let scratch = Scratch::new("start-newest");
        let kept = kept_and_newer(&scratch).await;
        let app = app(&scratch.0.join("home"), Source::Folder { dir: scratch.0.join("source-1") });

        start(&app, kept, limits(5_000, 5_000)).await.unwrap();
        assert_eq!(served(&app).await.as_deref(), Some("1"));
        assert!(app.start.read().await.is_none());
        assert!(previous(&app).await.is_empty());
        assert_eq!(app.home.current().as_deref(), Some("1"));
    }

    #[tokio::test]
    async fn a_start_opens_the_kept_release_when_the_check_fails() {
        let scratch = Scratch::new("start-failed");
        let kept = kept_and_newer(&scratch).await;
        let app = app(&scratch.0.join("home"), Source::Folder { dir: scratch.0.join("no-source") });

        assert!(start(&app, kept, limits(5_000, 5_000)).await.is_err());
        assert_eq!(served(&app).await.as_deref(), Some("1"));
        assert!(app.start.read().await.is_none());
        assert!(previous(&app).await.is_empty());
    }

    #[tokio::test]
    async fn a_slow_check_opens_the_kept_release_and_the_newer_one_takes_its_place_once_complete() {
        let scratch = Scratch::new("start-slow-check");
        let kept = kept_and_newer(&scratch).await;
        let gate = Arc::new(tokio::sync::Semaphore::new(0));
        let app = app(&scratch.0.join("home"), Source::Held { dir: scratch.0.join("source-2"), gate: Arc::clone(&gate) });

        let starting = tokio::spawn({
            let app = Arc::clone(&app);
            async move { start(&app, kept, limits(200, 5_000)).await }
        });
        served_becomes(&app, "1").await;
        assert!(app.start.read().await.is_none());
        assert!(!starting.is_finished(), "the check goes on");
        gate.add_permits(1);
        starting.await.unwrap().unwrap();
        served_becomes(&app, "2").await;
        assert_eq!(previous(&app).await, ["1"]);
        assert!(app.pending.read().await.is_none());
        assert_eq!(app.home.current().as_deref(), Some("2"));
        assert!(message(&app).await.contains("reload the tab"), "{}", message(&app).await);
    }

    #[tokio::test]
    async fn slow_first_parts_open_the_kept_release_and_the_newer_one_takes_its_place_once_complete() {
        let scratch = Scratch::new("start-slow-parts");
        let kept = kept_and_newer(&scratch).await;
        let core = scratch.0.join("source-2/parts/core.zip");
        let held = scratch.0.join("core.zip");
        fs::rename(&core, &held).unwrap();
        let app = app(&scratch.0.join("home"), Source::Folder { dir: scratch.0.join("source-2") });

        start(&app, kept, limits(5_000, 300)).await.unwrap();
        assert_eq!(served(&app).await.as_deref(), Some("1"));
        assert!(app.start.read().await.is_none());
        assert_eq!(app.home.current().as_deref(), Some("1"));
        let pending = app.pending.read().await.clone().expect("release 2 goes on downloading");
        assert_eq!(pending.release.manifest.version, "2");
        assert!(message(&app).await.contains("still downloading"), "{}", message(&app).await);
        fs::rename(&held, &core).unwrap();
        pending.prioritize_part("core").await;
        served_becomes(&app, "2").await;
        assert_eq!(previous(&app).await, ["1"]);
        assert!(app.pending.read().await.is_none());
        assert_eq!(app.home.current().as_deref(), Some("2"));
        assert!(message(&app).await.contains("reload the tab"), "{}", message(&app).await);
    }

    #[tokio::test]
    async fn a_newer_release_found_while_running_takes_the_place_of_the_one_served() {
        let scratch = Scratch::new("running-newer");
        let kept = kept_and_newer(&scratch).await;
        let app = app(&scratch.0.join("home"), Source::Folder { dir: scratch.0.join("source-2") });
        *app.primary.write().await = Some(Downloader::new(kept, Arc::clone(&app.source)));

        check_os(&app).await.unwrap();
        served_becomes(&app, "2").await;
        assert_eq!(previous(&app).await, ["1"]);
        assert!(app.pending.read().await.is_none());
        assert_eq!(app.home.current().as_deref(), Some("2"));
        assert!(message(&app).await.contains("reload the tab"), "{}", message(&app).await);
        check_os(&app).await.unwrap();
        assert_eq!(served(&app).await.as_deref(), Some("2"));
    }

    #[tokio::test]
    async fn a_newer_release_stops_the_one_fetched_beside_and_takes_its_place() {
        let scratch = Scratch::new("pending-replaced");
        let kept = kept_and_newer(&scratch).await;
        two_part_release(&scratch.0.join("source-3"), "3", 3);
        fs::remove_file(scratch.0.join("source-2/parts/core.zip")).unwrap();
        let app = app(&scratch.0.join("home"), Source::Folder { dir: scratch.0.join("source-3") });
        *app.primary.write().await = Some(Downloader::new(kept, Arc::clone(&app.source)));
        let bytes = fs::read(scratch.0.join("source-2/release.json")).unwrap();
        let two = manifest::verify(&bytes, &[public_key().as_str()]).unwrap().manifest;
        let two = Downloader::new(
            Arc::new(ReleaseDir::create(&app.home, &bytes, two).unwrap()),
            Arc::new(Source::Folder { dir: scratch.0.join("source-2") }),
        );
        *app.pending.write().await = Some(Arc::clone(&two));
        let fetching = tokio::spawn(Arc::clone(&two).run());

        check_os(&app).await.unwrap();
        tokio::time::timeout(Duration::from_secs(10), fetching)
            .await
            .expect("release 2 is no longer fetched")
            .unwrap();
        served_becomes(&app, "3").await;
        assert!(!two.release.complete());
        assert_eq!(previous(&app).await, ["1"]);
        assert_eq!(app.home.current().as_deref(), Some("3"));
    }

    #[tokio::test]
    async fn a_release_older_than_one_seen_is_refused() {
        let scratch = Scratch::new("older-refused");
        two_part_release(&scratch.0.join("source-1"), "1", 1);
        let app = app(&scratch.0.join("home"), Source::Folder { dir: scratch.0.join("source-1") });
        save_seen(&app.home, &Seen { os: 2, helper: 0 }).unwrap();

        let error = check_os(&app).await.unwrap_err();
        assert!(format!("{error:#}").contains("older than one already seen"), "{error:#}");
        assert!(served(&app).await.is_none());
        assert!(app.pending.read().await.is_none());
    }
}
