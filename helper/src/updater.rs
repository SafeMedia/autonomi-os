
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use tracing::{info, warn};

use crate::config::{HELPER_POINTER, HELPER_VERSION, MAX_MANIFEST_BYTES, UPDATE_CHECK_INTERVAL_SECS};
use crate::manifest::{self, platform_id, sha256_file, KIND_HELPER};
use crate::network::parse_address;
use crate::paths::Home;
use crate::release::{Downloader, ReleaseDir, Source};
use crate::server::{App, HelperUpdate};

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

pub async fn run(app: Arc<App>) {
    let mut retry = RETRY_FIRST_SECS;
    loop {
        let mut wait = UPDATE_CHECK_INTERVAL_SECS;
        match check_os(&app).await {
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

pub async fn check_os(app: &Arc<App>) -> Result<()> {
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

    let primary = app.primary.read().await.clone();
    if let Some(current) = &primary {
        if current.release.manifest.serial >= offered.serial {
            info!("release {} is the newest", current.release.manifest.version);
            return Ok(());
        }
        if !current.release.complete() {
            info!("release {} waits until {} is complete", offered.version, current.release.manifest.version);
            return Ok(());
        }
    }
    if let Some(pending) = app.pending.read().await.clone() {
        if pending.release.manifest.serial >= offered.serial {
            return Ok(());
        }
    }
    let dir = match ReleaseDir::open(&app.home, &offered.version, &trusted) {
        Ok(dir) if dir.manifest.serial == offered.serial => dir,
        _ => ReleaseDir::create(&app.home, &bytes, offered.clone())?,
    };
    let downloader = Downloader::new(Arc::new(dir), Arc::clone(&app.source));
    if primary.is_none() {
        app.home.set_current(&offered.version)?;
        *app.primary.write().await = Some(Arc::clone(&downloader));
        info!("release {} (signed by {}) is fetched and served as it arrives", offered.version, verified.signer);
        tokio::spawn(downloader.run());
    } else {
        *app.pending.write().await = Some(Arc::clone(&downloader));
        info!("release {} downloads beside the current one, for the next start", offered.version);
        let app = Arc::clone(app);
        tokio::spawn(async move {
            Arc::clone(&downloader).run().await;
            if downloader.release.complete() {
                let version = downloader.release.manifest.version.clone();
                if let Err(error) = app.home.set_current(&version) {
                    warn!("cannot make {version} current: {error}");
                }
                *app.message.write().await =
                    Some(format!("Autonomi OS {version} is downloaded: it opens at the next start of the helper."));
            }
        });
    }
    Ok(())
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
