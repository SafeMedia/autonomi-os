
use std::collections::{HashMap, VecDeque};
use std::fs::{self, File};
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use ant_core::data::XorName;
use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, Notify, RwLock};
use tracing::{info, warn};

use crate::config::MAX_MANIFEST_BYTES;
use crate::manifest::{self, sha256_file, Manifest, Part};
use crate::network::{address_hex, parse_address, Net};
use crate::paths::Home;

const RETRY_AFTER: Duration = Duration::from_secs(60);

pub enum Source {
    Network { net: Arc<Net>, pointer: XorName },
    Folder { dir: PathBuf },
    #[cfg(test)]
    Held { dir: PathBuf, gate: Arc<tokio::sync::Semaphore> },
}

impl Source {
    pub fn label(&self) -> &'static str {
        match self {
            Source::Network { .. } => "network",
            Source::Folder { .. } => "folder",
            #[cfg(test)]
            Source::Held { .. } => "folder",
        }
    }

    pub async fn manifest_bytes(&self) -> Result<Vec<u8>> {
        match self {
            Source::Network { net, pointer } => {
                let info = net.pointer(pointer).await?.ok_or_else(|| {
                    anyhow!("no release is published yet at the pointer {}", address_hex(pointer))
                })?;
                if info.kind != "chunk" {
                    bail!("the release pointer points at a {}, not at a file", info.kind);
                }
                let target = parse_address(&info.target)?;
                Ok(net.fetch_bytes(&target, MAX_MANIFEST_BYTES).await?.to_vec())
            }
            Source::Folder { dir } => {
                let path = dir.join("release.json");
                fs::read(&path).with_context(|| format!("cannot read {}", path.display()))
            }
            #[cfg(test)]
            Source::Held { dir, gate } => {
                let _permit = gate.acquire().await?;
                let path = dir.join("release.json");
                fs::read(&path).with_context(|| format!("cannot read {}", path.display()))
            }
        }
    }

    pub async fn fetch_to(
        &self,
        address: &str,
        relative: &str,
        out: &Path,
        on_progress: impl FnMut(u64, u64) + Send + 'static,
    ) -> Result<()> {
        match self {
            Source::Network { net, .. } => {
                let address = parse_address(address)?;
                net.download_file(&address, out, on_progress).await?;
            }
            Source::Folder { dir } => {
                let from = dir.join(relative);
                tokio::fs::copy(&from, out)
                    .await
                    .with_context(|| format!("cannot read {}", from.display()))?;
            }
            #[cfg(test)]
            Source::Held { dir, .. } => {
                let from = dir.join(relative);
                tokio::fs::copy(&from, out)
                    .await
                    .with_context(|| format!("cannot read {}", from.display()))?;
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug)]
pub struct PackItem {
    pub id: String,
    pub file: String,
    pub address: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Deserialize)]
struct PackIndexEntry {
    id: String,
    #[serde(default)]
    file: Option<String>,
    #[serde(default)]
    autonomi: Option<String>,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    sha256: String,
}

pub struct ReleaseDir {
    pub dir: PathBuf,
    pub manifest: Manifest,
}

impl ReleaseDir {
    pub fn open(home: &Home, version: &str, trusted: &[&str]) -> Result<Self> {
        let dir = home.release(version);
        let bytes = fs::read(dir.join("manifest.json"))
            .with_context(|| format!("no manifest in {}", dir.display()))?;
        let verified = manifest::verify(&bytes, trusted)?;
        if verified.manifest.version != version {
            bail!("the release in {} says it is {}", dir.display(), verified.manifest.version);
        }
        Ok(Self { dir, manifest: verified.manifest })
    }

    pub fn create(home: &Home, bytes: &[u8], manifest: Manifest) -> Result<Self> {
        let dir = home.release(&manifest.version);
        fs::create_dir_all(dir.join("parts"))?;
        fs::create_dir_all(dir.join("root"))?;
        let path = dir.join("manifest.json");
        let tmp = dir.join("manifest.json.tmp");
        fs::write(&tmp, bytes)?;
        fs::rename(&tmp, &path)?;
        Ok(Self { dir, manifest })
    }

    pub fn root(&self) -> PathBuf {
        self.dir.join("root")
    }

    fn zip_path(&self, name: &str) -> PathBuf {
        self.dir.join("parts").join(format!("{name}.zip"))
    }

    fn done_marker(&self, name: &str) -> PathBuf {
        self.dir.join("parts").join(format!("{name}.ok"))
    }

    fn files_list(&self, name: &str) -> PathBuf {
        self.dir.join("parts").join(format!("{name}.files.json"))
    }

    pub fn part_done(&self, name: &str) -> bool {
        self.done_marker(name).exists()
    }

    pub fn essential_ready(&self) -> bool {
        self.manifest.parts.iter().filter(|p| p.essential).all(|p| self.part_done(&p.name))
    }

    pub fn parts_done(&self) -> bool {
        self.manifest.parts.iter().all(|p| self.part_done(&p.name))
    }

    pub fn pack_items(&self) -> Vec<PackItem> {
        let Some(packs) = &self.manifest.packs else {
            return Vec::new();
        };
        let path = self.root().join(&packs.index);
        let Ok(text) = fs::read_to_string(&path) else {
            return Vec::new();
        };
        let Ok(entries) = serde_json::from_str::<Vec<PackIndexEntry>>(&text) else {
            warn!("{} is not a packs index", path.display());
            return Vec::new();
        };
        entries
            .into_iter()
            .filter_map(|e| {
                let file = e.file?;
                let name = file.rsplit('/').next()?.to_string();
                let address = e.autonomi?;
                if !crate::paths::is_safe_name(&name) || !manifest::is_hex(&address, 64) || e.size == 0 {
                    return None;
                }
                Some(PackItem { id: e.id, file: name, address, size: e.size, sha256: e.sha256 })
            })
            .collect()
    }

    pub fn pack_path(&self, item: &PackItem) -> PathBuf {
        self.root().join("packs").join(&item.file)
    }

    pub fn pack_done(&self, item: &PackItem) -> bool {
        fs::metadata(self.pack_path(item)).map(|m| m.len() == item.size).unwrap_or(false)
    }

    pub fn is_pack(&self, file: &str) -> Option<PackItem> {
        self.pack_items().into_iter().find(|p| p.file == file)
    }

    pub fn complete(&self) -> bool {
        self.parts_done() && self.pack_items().iter().all(|p| self.pack_done(p))
    }

    pub fn part_for(&self, path: &str) -> Option<&Part> {
        let mut best: Option<(&Part, usize)> = None;
        for part in &self.manifest.parts {
            for prefix in &part.paths {
                let covers = if prefix.ends_with('/') { path.starts_with(prefix.as_str()) } else { path == prefix };
                if covers && best.map_or(true, |(_, len)| prefix.len() > len) {
                    best = Some((part, prefix.len()));
                }
            }
        }
        best.map(|(part, _)| part)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PartState {
    Queued,
    Downloading,
    Verifying,
    Extracting,
    Done,
    Error,
}

#[derive(Clone, Debug, Serialize)]
pub struct PartStatus {
    pub name: String,
    pub essential: bool,
    pub size: u64,
    pub state: PartState,
    pub bytes: u64,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct PacksStatus {
    pub done: u32,
    pub total: u32,
    pub current: Option<String>,
    pub bytes: u64,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct ReleaseStatus {
    pub version: String,
    pub serial: u64,
    pub built: String,
    pub ready: bool,
    pub complete: bool,
    pub expired: bool,
    pub parts: Vec<PartStatus>,
    pub packs: PacksStatus,
}

enum Item {
    Part(Part),
    Pack(PackItem),
}

pub struct Downloader {
    pub release: Arc<ReleaseDir>,
    source: Arc<Source>,
    parts: RwLock<Vec<PartStatus>>,
    packs: RwLock<PacksStatus>,
    live: Arc<AtomicU64>,
    priority: Mutex<VecDeque<String>>,
    cooling: Mutex<HashMap<String, Instant>>,
    pub changed: Notify,
    wake: Notify,
    stopped: AtomicBool,
}

impl Downloader {
    pub fn new(release: Arc<ReleaseDir>, source: Arc<Source>) -> Arc<Self> {
        let parts = release
            .manifest
            .ordered_parts()
            .into_iter()
            .map(|p| {
                let done = release.part_done(&p.name);
                PartStatus {
                    name: p.name.clone(),
                    essential: p.essential,
                    size: p.size,
                    state: if done { PartState::Done } else { PartState::Queued },
                    bytes: if done { p.size } else { 0 },
                    error: None,
                }
            })
            .collect();
        Arc::new(Self {
            release,
            source,
            parts: RwLock::new(parts),
            packs: RwLock::new(PacksStatus::default()),
            live: Arc::new(AtomicU64::new(0)),
            priority: Mutex::new(VecDeque::new()),
            cooling: Mutex::new(HashMap::new()),
            changed: Notify::new(),
            wake: Notify::new(),
            stopped: AtomicBool::new(false),
        })
    }

    pub fn stop(&self) {
        self.stopped.store(true, Ordering::Relaxed);
        self.wake.notify_one();
    }

    fn is_stopped(&self) -> bool {
        self.stopped.load(Ordering::Relaxed)
    }

    pub async fn status(&self) -> ReleaseStatus {
        let mut parts = self.parts.read().await.clone();
        let live = self.live.load(Ordering::Relaxed);
        for part in &mut parts {
            if part.state == PartState::Downloading {
                part.bytes = live.min(part.size);
            }
        }
        let mut packs = self.packs.read().await.clone();
        let items = self.release.pack_items();
        packs.total = items.len() as u32;
        packs.done = items.iter().filter(|p| self.release.pack_done(p)).count() as u32;
        if packs.current.is_some() {
            packs.bytes = live;
        }
        ReleaseStatus {
            version: self.release.manifest.version.clone(),
            serial: self.release.manifest.serial,
            built: self.release.manifest.built.clone(),
            ready: self.release.essential_ready(),
            complete: self.release.complete(),
            expired: self.release.manifest.expired(),
            parts,
            packs,
        }
    }

    pub async fn prioritize_part(&self, name: &str) {
        self.priority.lock().await.push_front(format!("part:{name}"));
        self.cooling.lock().await.remove(&format!("part:{name}"));
        self.wake.notify_one();
    }

    pub async fn prioritize_pack(&self, file: &str) {
        self.priority.lock().await.push_front(format!("pack:{file}"));
        self.cooling.lock().await.remove(&format!("pack:{file}"));
        self.wake.notify_one();
    }

    pub async fn wait_until_ready(&self, max: Duration) -> bool {
        let deadline = Instant::now() + max;
        loop {
            if self.release.essential_ready() {
                return true;
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return false;
            }
            let _ = tokio::time::timeout(left.min(Duration::from_secs(2)), self.changed.notified()).await;
        }
    }

    pub async fn wait_for_part(&self, name: &str, max: Duration) -> bool {
        let deadline = Instant::now() + max;
        loop {
            if self.release.part_done(name) {
                return true;
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return false;
            }
            let _ = tokio::time::timeout(left.min(Duration::from_secs(2)), self.changed.notified()).await;
        }
    }

    pub async fn wait_for_pack(&self, item: &PackItem, max: Duration) -> bool {
        let deadline = Instant::now() + max;
        loop {
            if self.release.pack_done(item) {
                return true;
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return false;
            }
            let _ = tokio::time::timeout(left.min(Duration::from_secs(2)), self.changed.notified()).await;
        }
    }

    async fn cooling_down(&self, key: &str) -> bool {
        let cooling = self.cooling.lock().await;
        cooling.get(key).is_some_and(|until| *until > Instant::now())
    }

    async fn next_item(&self) -> Option<Item> {
        let manifest = &self.release.manifest;
        loop {
            let Some(key) = self.priority.lock().await.pop_front() else { break };
            if let Some(name) = key.strip_prefix("part:") {
                if let Some(part) = manifest.part(name) {
                    if !self.release.part_done(name) {
                        return Some(Item::Part(part.clone()));
                    }
                }
            } else if let Some(file) = key.strip_prefix("pack:") {
                if let Some(item) = self.release.is_pack(file) {
                    if !self.release.pack_done(&item) {
                        return Some(Item::Pack(item));
                    }
                }
            }
        }
        for part in manifest.ordered_parts() {
            if !self.release.part_done(&part.name) && !self.cooling_down(&format!("part:{}", part.name)).await {
                return Some(Item::Part(part.clone()));
            }
        }
        if self.release.parts_done() {
            for item in self.release.pack_items() {
                if !self.release.pack_done(&item) && !self.cooling_down(&format!("pack:{}", item.file)).await {
                    return Some(Item::Pack(item));
                }
            }
        }
        None
    }

    pub async fn run(self: Arc<Self>) {
        loop {
            if self.is_stopped() {
                info!("release {} is no longer fetched: a newer one replaces it", self.release.manifest.version);
                return;
            }
            match self.next_item().await {
                Some(Item::Part(part)) => {
                    let key = format!("part:{}", part.name);
                    if let Err(error) = self.fetch_part(&part).await {
                        warn!("part {}: {error:#}", part.name);
                        self.set_part(&part.name, PartState::Error, Some(format!("{error:#}"))).await;
                        self.cooling.lock().await.insert(key, Instant::now() + RETRY_AFTER);
                    }
                    self.changed.notify_waiters();
                }
                Some(Item::Pack(item)) => {
                    let key = format!("pack:{}", item.file);
                    if let Err(error) = self.fetch_pack(&item).await {
                        warn!("pack {}: {error:#}", item.file);
                        self.packs.write().await.error = Some(format!("{}: {error:#}", item.id));
                        self.cooling.lock().await.insert(key, Instant::now() + RETRY_AFTER);
                    }
                    self.changed.notify_waiters();
                }
                None => {
                    if self.release.complete() {
                        info!("release {} is complete", self.release.manifest.version);
                        self.changed.notify_waiters();
                        return;
                    }
                    tokio::select! {
                        _ = self.wake.notified() => {}
                        _ = tokio::time::sleep(Duration::from_secs(20)) => {}
                    }
                }
            }
        }
    }

    async fn set_part(&self, name: &str, state: PartState, error: Option<String>) {
        let mut parts = self.parts.write().await;
        if let Some(part) = parts.iter_mut().find(|p| p.name == name) {
            part.state = state;
            part.error = error;
            if state == PartState::Done {
                part.bytes = part.size;
            }
        }
    }

    async fn fetch_part(&self, part: &Part) -> Result<()> {
        if self.reuse_part(part).await {
            return Ok(());
        }
        let zip = self.release.zip_path(&part.name);
        let tmp = zip.with_extension("zip.part");
        let _ = fs::remove_file(&tmp);
        info!("part {}: downloading {} bytes", part.name, part.size);
        self.live.store(0, Ordering::Relaxed);
        self.set_part(&part.name, PartState::Downloading, None).await;
        let live = Arc::clone(&self.live);
        let size = part.size;
        self.source
            .fetch_to(&part.address, &format!("parts/{}.zip", part.name), &tmp, move |fetched, total| {
                if total > 0 {
                    live.store(size * fetched / total, Ordering::Relaxed);
                }
            })
            .await?;
        self.set_part(&part.name, PartState::Verifying, None).await;
        let expected = (part.sha256.clone(), part.size);
        let checked = tmp.clone();
        let (hash, len) = tokio::task::spawn_blocking(move || sha256_file(&checked)).await??;
        if (hash.as_str(), len) != (expected.0.as_str(), expected.1) {
            let _ = fs::remove_file(&tmp);
            bail!("the downloaded part is not the one the manifest names ({len} bytes, {hash})");
        }
        fs::rename(&tmp, &zip)?;
        self.set_part(&part.name, PartState::Extracting, None).await;
        let root = self.release.root();
        let zip_for_extract = zip.clone();
        let (files, listed) = tokio::task::spawn_blocking(move || extract_zip(&zip_for_extract, &root)).await??;
        if let Some(entries) = listed {
            write_files_list(&self.release.files_list(&part.name), &entries)?;
        }
        fs::write(self.release.done_marker(&part.name), format!("{}\n", part.sha256))?;
        let _ = fs::remove_file(&zip);
        info!("part {}: {files} files in place", part.name);
        self.set_part(&part.name, PartState::Done, None).await;
        Ok(())
    }

    async fn reuse_part(&self, part: &Part) -> bool {
        let this = self.release.dir.clone();
        let sha256 = part.sha256.clone();
        let Ok(Some((from, entries))) = tokio::task::spawn_blocking(move || kept_part(&this, &sha256)).await else {
            return false;
        };
        let from_version = from.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        self.set_part(&part.name, PartState::Extracting, None).await;
        let from_root = from.join("root");
        let to_root = self.release.root();
        let listed = entries.clone();
        let linked = tokio::task::spawn_blocking(move || link_files(&from_root, &to_root, &listed)).await;
        let files = match linked {
            Ok(Ok(files)) => files,
            Ok(Err(error)) => {
                warn!("part {}: the copy in release {from_version} cannot be used ({error:#}); fetching it", part.name);
                return false;
            }
            Err(error) => {
                warn!("part {}: {error}", part.name);
                return false;
            }
        };
        let marked = write_files_list(&self.release.files_list(&part.name), &entries)
            .and_then(|()| Ok(fs::write(self.release.done_marker(&part.name), format!("{}\n", part.sha256))?));
        if let Err(error) = marked {
            warn!("part {}: {error:#}; fetching it", part.name);
            return false;
        }
        info!("part {}: {files} files in place from release {from_version}, not fetched again", part.name);
        self.set_part(&part.name, PartState::Done, None).await;
        true
    }

    async fn fetch_pack(&self, item: &PackItem) -> Result<()> {
        let target = self.release.pack_path(item);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let tmp = target.with_extension("zip.part");
        self.live.store(0, Ordering::Relaxed);
        {
            let mut packs = self.packs.write().await;
            packs.current = Some(item.id.clone());
            packs.error = None;
        }
        let this = self.release.dir.clone();
        let kept = item.clone();
        let link_to = tmp.clone();
        if let Ok(Some(from_version)) = tokio::task::spawn_blocking(move || link_kept_pack(&this, &kept, &link_to)).await {
            fs::rename(&tmp, &target)?;
            self.packs.write().await.current = None;
            info!("pack {}: in place from release {from_version}, not fetched again", item.id);
            return Ok(());
        }
        let _ = fs::remove_file(&tmp);
        info!("pack {}: downloading {} bytes", item.id, item.size);
        let live = Arc::clone(&self.live);
        let size = item.size;
        self.source
            .fetch_to(&item.address, &format!("packs/{}", item.file), &tmp, move |fetched, total| {
                if total > 0 {
                    live.store(size * fetched / total, Ordering::Relaxed);
                }
            })
            .await?;
        let checked = tmp.clone();
        let (hash, len) = tokio::task::spawn_blocking(move || sha256_file(&checked)).await??;
        if len != item.size || (!item.sha256.is_empty() && hash != item.sha256) {
            let _ = fs::remove_file(&tmp);
            bail!("the downloaded pack is not the one the index names");
        }
        fs::rename(&tmp, &target)?;
        self.packs.write().await.current = None;
        info!("pack {}: in place", item.id);
        Ok(())
    }
}

fn extract_zip(zip_path: &Path, root: &Path) -> Result<(u64, Option<Vec<String>>)> {
    let file = File::open(zip_path)?;
    let mut archive = zip::ZipArchive::new(file).context("the part is not a zip")?;
    let mut count = 0u64;
    let mut listed = Some(Vec::with_capacity(archive.len()));
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index)?;
        let Some(relative) = entry.enclosed_name() else {
            bail!(
                "the zip holds a path outside the folder: {}",
                String::from_utf8_lossy(entry.name_raw())
            );
        };
        let target = root.join(&relative);
        match (listed.as_mut(), listed_text(&relative)) {
            (Some(entries), Some(text)) => entries.push(if entry.is_dir() { format!("{text}/") } else { text }),
            _ => listed = None,
        }
        if entry.is_dir() {
            fs::create_dir_all(&target)?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let tmp = part_file(&target);
        {
            let mut out = File::create(&tmp)?;
            io::copy(&mut entry, &mut out)?;
        }
        fs::rename(&tmp, &target)?;
        count += 1;
    }
    Ok((count, listed))
}

fn part_file(target: &Path) -> PathBuf {
    let name = target.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    target.with_file_name(format!("{name}.part"))
}

fn listed_text(relative: &Path) -> Option<String> {
    let pieces = relative
        .components()
        .map(|c| match c {
            Component::Normal(piece) => piece.to_str(),
            _ => None,
        })
        .collect::<Option<Vec<&str>>>()?;
    (!pieces.is_empty()).then(|| pieces.join("/"))
}

fn listed_path(entry: &str) -> Option<PathBuf> {
    let text = entry.strip_suffix('/').unwrap_or(entry);
    let path = Path::new(text);
    let inside = !text.is_empty() && path.components().all(|c| matches!(c, Component::Normal(_)));
    inside.then(|| path.to_path_buf())
}

fn write_files_list(path: &Path, entries: &[String]) -> Result<()> {
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec(entries)?)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

fn kept_part(this: &Path, sha256: &str) -> Option<(PathBuf, Vec<String>)> {
    let releases = this.parent()?;
    for release in fs::read_dir(releases).ok()?.flatten() {
        let dir = release.path();
        if dir == this {
            continue;
        }
        let Ok(markers) = fs::read_dir(dir.join("parts")) else { continue };
        for marker in markers.flatten() {
            let path = marker.path();
            if path.extension().and_then(|e| e.to_str()) != Some("ok") {
                continue;
            }
            if !fs::read_to_string(&path).is_ok_and(|text| text.trim() == sha256) {
                continue;
            }
            let listed = fs::read(path.with_extension("files.json"))
                .ok()
                .and_then(|bytes| serde_json::from_slice::<Vec<String>>(&bytes).ok());
            if let Some(entries) = listed {
                return Some((dir, entries));
            }
        }
    }
    None
}

fn link_files(from_root: &Path, to_root: &Path, entries: &[String]) -> Result<u64> {
    let mut count = 0u64;
    for entry in entries {
        let relative =
            listed_path(entry).ok_or_else(|| anyhow!("the files list holds a path outside the folder: {entry}"))?;
        let target = to_root.join(&relative);
        if entry.ends_with('/') {
            fs::create_dir_all(&target)?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let from = from_root.join(&relative);
        let tmp = part_file(&target);
        let _ = fs::remove_file(&tmp);
        if fs::hard_link(&from, &tmp).is_err() {
            fs::copy(&from, &tmp).with_context(|| format!("{} is not there", from.display()))?;
        }
        fs::rename(&tmp, &target)?;
        count += 1;
    }
    Ok(count)
}

fn link_kept_pack(this: &Path, item: &PackItem, out: &Path) -> Option<String> {
    if item.sha256.is_empty() {
        return None;
    }
    let releases = this.parent()?;
    for release in fs::read_dir(releases).ok()?.flatten() {
        let dir = release.path();
        if dir == this {
            continue;
        }
        let from = dir.join("root").join("packs").join(&item.file);
        if !fs::metadata(&from).is_ok_and(|m| m.is_file() && m.len() == item.size) {
            continue;
        }
        if !sha256_file(&from).is_ok_and(|(hash, _)| hash == item.sha256) {
            continue;
        }
        let _ = fs::remove_file(out);
        if fs::hard_link(&from, out).is_ok() || fs::copy(&from, out).is_ok() {
            return Some(release.file_name().to_string_lossy().into_owned());
        }
    }
    None
}

pub fn remove_older_releases(home: &Home, current: &ReleaseDir, trusted: &[&str]) -> usize {
    if !current.complete() {
        return 0;
    }
    let Ok(entries) = fs::read_dir(home.releases()) else {
        return 0;
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let Some(version) = entry.file_name().to_str().map(str::to_owned) else { continue };
        if version == current.manifest.version || !crate::paths::is_safe_name(&version) {
            continue;
        }
        let Ok(old) = ReleaseDir::open(home, &version, trusted) else { continue };
        if old.manifest.serial >= current.manifest.serial {
            continue;
        }
        match fs::remove_dir_all(&old.dir) {
            Ok(()) => {
                info!("release {version}, older than {}, is removed", current.manifest.version);
                removed += 1;
            }
            Err(error) => warn!("release {version} could not be removed: {error}"),
        }
    }
    removed
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{public_key, sign, write, Scratch};
    use std::io::Write;

    fn signed_manifest(version: &str, serial: u64) -> Vec<u8> {
        sign(serde_json::json!({
            "format": "autonomi-os-release/1",
            "kind": "os",
            "version": version,
            "serial": serial,
            "parts": [{ "name": "core", "size": 1, "sha256": "ab".repeat(32), "essential": true, "paths": ["System/"] }],
        }))
    }

    #[test]
    fn listed_paths_stay_inside_the_root() {
        assert_eq!(listed_path("System/Ant/os-help.md"), Some(PathBuf::from("System/Ant/os-help.md")));
        assert_eq!(listed_path("Program Files/BoxedWine/"), Some(PathBuf::from("Program Files/BoxedWine")));
        for outside in ["", "/", "../secret", "a/../../b", "/etc/passwd", "./a"] {
            assert_eq!(listed_path(outside), None, "{outside}");
        }
    }

    #[test]
    fn extracting_lists_the_files_and_folders_put_in_place() {
        let scratch = Scratch::new("extract");
        let zip_path = scratch.0.join("part.zip");
        {
            let mut zip = zip::ZipWriter::new(File::create(&zip_path).unwrap());
            let options =
                zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
            zip.add_directory("Empty/", options).unwrap();
            zip.start_file("System/a.txt", options).unwrap();
            zip.write_all(b"a").unwrap();
            zip.start_file("b.txt", options).unwrap();
            zip.write_all(b"bb").unwrap();
            zip.finish().unwrap();
        }
        let root = scratch.0.join("root");
        let (files, listed) = extract_zip(&zip_path, &root).unwrap();
        assert_eq!(files, 2);
        assert_eq!(listed.unwrap(), ["Empty/", "System/a.txt", "b.txt"]);
        assert_eq!(fs::read(root.join("System/a.txt")).unwrap(), b"a");
        assert!(root.join("Empty").is_dir());
    }

    #[test]
    fn a_part_kept_by_another_release_is_found_by_its_sha256_and_linked() {
        let scratch = Scratch::new("reuse-part");
        let old = scratch.0.join("2026.11.30");
        let new = scratch.0.join("2026.11.30.2");
        let sha256 = "ab".repeat(32);
        write(&old.join("parts/core.ok"), format!("{sha256}\n").as_bytes());
        write(&old.join("parts/core.files.json"), br#"["Empty/","System/a.txt","b.txt"]"#);
        write(&old.join("root/System/a.txt"), b"a");
        write(&old.join("root/b.txt"), b"bb");
        fs::create_dir_all(old.join("root/Empty")).unwrap();
        fs::create_dir_all(new.join("root")).unwrap();

        assert!(kept_part(&new, &"cd".repeat(32)).is_none());
        let (from, entries) = kept_part(&new, &sha256).unwrap();
        assert_eq!(from, old);
        assert_eq!(link_files(&from.join("root"), &new.join("root"), &entries).unwrap(), 2);
        assert_eq!(fs::read(new.join("root/System/a.txt")).unwrap(), b"a");
        assert!(new.join("root/Empty").is_dir());
        fs::remove_dir_all(&old).unwrap();
        assert_eq!(fs::read(new.join("root/b.txt")).unwrap(), b"bb");
    }

    #[test]
    fn a_kept_part_missing_a_file_or_leading_outside_is_not_used() {
        let scratch = Scratch::new("reuse-missing");
        let old = scratch.0.join("old");
        let new = scratch.0.join("new");
        write(&old.join("root/b.txt"), b"bb");
        fs::create_dir_all(new.join("root")).unwrap();
        let missing = ["b.txt".to_string(), "gone.txt".to_string()];
        assert!(link_files(&old.join("root"), &new.join("root"), &missing).is_err());
        let outside = ["../escape.txt".to_string()];
        assert!(link_files(&old.join("root"), &new.join("root"), &outside).is_err());
        assert!(!scratch.0.join("escape.txt").exists());
    }

    #[test]
    fn a_pack_kept_by_another_release_is_linked_only_when_its_sha256_matches() {
        let scratch = Scratch::new("reuse-pack");
        let old = scratch.0.join("2026.11.30");
        let new = scratch.0.join("2026.11.30.2");
        write(&old.join("root/packs/snake.zip"), b"snake pack");
        fs::create_dir_all(new.join("root/packs")).unwrap();
        let (sha256, size) = sha256_file(&old.join("root/packs/snake.zip")).unwrap();
        let mut item = PackItem { id: "snake".into(), file: "snake.zip".into(), address: "0".repeat(64), size, sha256 };
        let out = new.join("root/packs/snake.zip.part");
        assert_eq!(link_kept_pack(&new, &item, &out).as_deref(), Some("2026.11.30"));
        assert_eq!(fs::read(&out).unwrap(), b"snake pack");
        fs::remove_file(&out).unwrap();
        item.sha256 = "0".repeat(64);
        assert_eq!(link_kept_pack(&new, &item, &out), None);
        assert!(!out.exists());
    }

    #[test]
    fn releases_older_than_a_complete_one_served_are_removed_and_nothing_else() {
        let scratch = Scratch::new("remove-older");
        let home = Home::locate(Some(&scratch.0)).unwrap();
        let public = public_key();
        let trusted = [public.as_str()];
        let make = |version: &str, serial: u64| {
            let bytes = signed_manifest(version, serial);
            let manifest = manifest::verify(&bytes, &trusted).unwrap().manifest;
            ReleaseDir::create(&home, &bytes, manifest).unwrap()
        };
        let older = make("2026.11.30", 2);
        let current = make("2026.11.30.2", 3);
        let newer = make("2026.11.30.3", 4);
        fs::create_dir_all(home.releases().join("not-a-release")).unwrap();

        assert_eq!(remove_older_releases(&home, &current, &trusted), 0);
        write(&current.done_marker("core"), b"done\n");
        assert_eq!(remove_older_releases(&home, &current, &trusted), 1);
        assert!(!older.dir.exists());
        assert!(current.dir.exists() && newer.dir.exists());
        assert!(home.releases().join("not-a-release").exists());
    }
}
