
use std::fs::{self, File};
use std::future::Future;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use base64::Engine;
use ed25519_dalek::{Signer, SigningKey};
use serde_json::{json, Value};
use tokio::sync::{Mutex, Notify, RwLock};

use crate::manifest::{self, sha256_file};
use crate::network::Net;
use crate::paths::Home;
use crate::release::{Downloader, ReleaseDir, Source};
use crate::server::{App, HelperUpdate, Mode};

pub struct Scratch(pub PathBuf);

impl Scratch {
    pub fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("autonomi-os-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

pub fn write(path: &Path, bytes: &[u8]) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, bytes).unwrap();
}

fn base64url(bytes: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

fn key() -> SigningKey {
    SigningKey::from_bytes(&[7u8; 32])
}

pub fn public_key() -> String {
    base64url(&key().verifying_key().to_bytes())
}

pub fn sign(mut value: Value) -> Vec<u8> {
    let canonical = manifest::canonical_json(&value).unwrap();
    value["signature"] = json!({
        "algorithm": "ed25519",
        "publicKey": public_key(),
        "signature": base64url(&key().sign(canonical.as_bytes()).to_bytes()),
    });
    serde_json::to_vec(&value).unwrap()
}

pub struct PartSpec<'a> {
    pub name: &'a str,
    pub essential: bool,
    pub paths: &'a [&'a str],
    pub files: &'a [(&'a str, &'a str)],
}

pub fn release_folder(dir: &Path, version: &str, serial: u64, parts: &[PartSpec]) {
    fs::create_dir_all(dir.join("parts")).unwrap();
    let mut listed = Vec::new();
    for (order, part) in parts.iter().enumerate() {
        let zip_path = dir.join("parts").join(format!("{}.zip", part.name));
        let mut zip = zip::ZipWriter::new(File::create(&zip_path).unwrap());
        let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        for (path, text) in part.files {
            zip.start_file(*path, options).unwrap();
            zip.write_all(text.as_bytes()).unwrap();
        }
        zip.finish().unwrap();
        let (sha256, size) = sha256_file(&zip_path).unwrap();
        listed.push(json!({
            "name": part.name,
            "size": size,
            "sha256": sha256,
            "files": part.files.len(),
            "paths": part.paths,
            "essential": part.essential,
            "order": order,
        }));
    }
    let bytes = sign(json!({
        "format": "autonomi-os-release/1",
        "kind": "os",
        "version": version,
        "serial": serial,
        "parts": listed,
    }));
    fs::write(dir.join("release.json"), bytes).unwrap();
}

pub fn two_part_release(dir: &Path, version: &str, serial: u64) {
    let page = format!("<p>{version}</p>");
    let chunk = format!("_next/static/{version}.js");
    let program = format!("program of {version}");
    release_folder(
        dir,
        version,
        serial,
        &[
            PartSpec {
                name: "core",
                essential: true,
                paths: &["_next/", "index.html"],
                files: &[("index.html", page.as_str()), (chunk.as_str(), version)],
            },
            PartSpec {
                name: "programs",
                essential: false,
                paths: &["Program Files/"],
                files: &[("Program Files/p.txt", program.as_str())],
            },
        ],
    );
}

pub fn app(home: &Path, source: Source) -> Arc<App> {
    Arc::new(App {
        secret: "0".repeat(64),
        home: Home::locate(Some(home)).unwrap(),
        port: crate::config::PORT,
        net: Net::new(home.join("peers").join("cache.json")),
        source: Arc::new(source),
        mode: Mode::Release,
        primary: RwLock::new(None),
        pending: RwLock::new(None),
        previous: RwLock::new(Vec::new()),
        start: RwLock::new(None),
        switch: Mutex::new(()),
        helper_update: RwLock::new(HelperUpdate::default()),
        message: RwLock::new(None),
        started: Instant::now(),
        trusted: vec![public_key()],
        self_update: false,
        check_now: Notify::new(),
    })
}

pub async fn installed(home: &Path, source: &Path) -> Arc<ReleaseDir> {
    let home = Home::locate(Some(home)).unwrap();
    let bytes = fs::read(source.join("release.json")).unwrap();
    let manifest = manifest::verify(&bytes, &[public_key().as_str()]).unwrap().manifest;
    let version = manifest.version.clone();
    let release = Arc::new(ReleaseDir::create(&home, &bytes, manifest).unwrap());
    let downloader = Downloader::new(Arc::clone(&release), Arc::new(Source::Folder { dir: source.to_path_buf() }));
    tokio::time::timeout(Duration::from_secs(20), downloader.run())
        .await
        .expect("the release arrives whole");
    home.set_current(&version).unwrap();
    release
}

pub async fn served(app: &App) -> Option<String> {
    app.primary.read().await.as_ref().map(|d| d.release.manifest.version.clone())
}

pub async fn previous(app: &App) -> Vec<String> {
    app.previous.read().await.iter().map(|r| r.manifest.version.clone()).collect()
}

pub async fn eventually<F, Fut>(what: &str, mut condition: F)
where
    F: FnMut() -> Fut,
    Fut: Future<Output = bool>,
{
    let deadline = Instant::now() + Duration::from_secs(10);
    while !condition().await {
        assert!(Instant::now() < deadline, "{what}: not so after ten seconds");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}
