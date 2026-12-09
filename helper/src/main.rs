
mod config;
mod manifest;
mod network;
mod paths;
mod release;
mod server;
#[cfg(test)]
mod testing;
mod updater;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

use anyhow::{anyhow, bail, Context, Result};
use clap::{Args, Parser, Subcommand};
use tokio::net::TcpListener;
use tokio::sync::{Mutex, Notify, RwLock};
use tracing::{info, warn};
use tracing_subscriber::EnvFilter;

use crate::config::{HELPER_NAME, HELPER_VERSION, HOST, OS_POINTER, PORT, TRUSTED_KEYS};
use crate::network::{parse_address, Net};
use crate::paths::Home;
use crate::release::{ReleaseDir, Source};
use crate::server::{App, HelperUpdate, Mode};
use crate::updater::StartLimits;

#[derive(Parser)]
#[command(
    name = "autonomi-os",
    version,
    about = "Runs Autonomi OS on this computer, from the Autonomi network.",
    long_about = "Runs Autonomi OS on this computer. The OS is downloaded from the Autonomi \
network in signed parts, kept on this disk, served at http://127.0.0.1:27156 and \
opened in your browser; later starts work offline. The helper only reads from \
the network: it holds no wallet and uploads nothing."
)]
#[command(args_conflicts_with_subcommands = true)]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
    #[command(flatten)]
    run: RunArgs,
}

#[derive(Args, Clone, Default)]
struct RunArgs {
    #[arg(long)]
    no_browser: bool,
    #[arg(long, default_value = HOST)]
    host: String,
    #[arg(long, value_name = "FOLDER")]
    source: Option<PathBuf>,
    #[arg(long)]
    no_self_update: bool,
    #[arg(long, value_name = "FOLDER")]
    home: Option<PathBuf>,
    #[arg(long, hide = true, value_name = "BASE64URL")]
    trust_key: Vec<String>,
    #[arg(long, hide = true)]
    port: Option<u16>,
    #[arg(long, hide = true, value_name = "ADDRESS")]
    pointer: Option<String>,
}

#[derive(Subcommand)]
enum Command {
    Run(RunArgs),
    ServeDir {
        folder: PathBuf,
        #[command(flatten)]
        args: RunArgs,
    },
    Status {
        #[arg(long, hide = true)]
        port: Option<u16>,
        #[arg(long)]
        json: bool,
    },
    Update {
        #[arg(long, hide = true)]
        port: Option<u16>,
        #[arg(long, value_name = "FOLDER")]
        home: Option<PathBuf>,
    },
    Verify {
        file: PathBuf,
        #[arg(long, hide = true, value_name = "BASE64URL")]
        trust_key: Vec<String>,
    },
    Fetch {
        address: String,
        #[arg(short, long)]
        output: Option<PathBuf>,
        #[arg(long, value_name = "FOLDER")]
        home: Option<PathBuf>,
    },
    Pointer {
        address: String,
        #[arg(long, value_name = "FOLDER")]
        home: Option<PathBuf>,
    },
    Paths {
        #[arg(long, value_name = "FOLDER")]
        home: Option<PathBuf>,
    },
}

#[tokio::main(flavor = "multi_thread")]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("warn,autonomi_os=info")),
        )
        .with_target(false)
        .init();
    let cli = Cli::parse();
    match cli.command {
        None => run(cli.run, None).await,
        Some(Command::Run(args)) => run(args, None).await,
        Some(Command::ServeDir { folder, args }) => run(args, Some(folder)).await,
        Some(Command::Status { port, json }) => status(port.unwrap_or(PORT), json).await,
        Some(Command::Update { port, home }) => update(port.unwrap_or(PORT), home).await,
        Some(Command::Verify { file, trust_key }) => verify(&file, trust_key),
        Some(Command::Fetch { address, output, home }) => fetch(&address, output, home).await,
        Some(Command::Pointer { address, home }) => pointer(&address, home).await,
        Some(Command::Paths { home }) => paths(home),
    }
}

fn trusted_keys(extra: &[String]) -> Vec<String> {
    let mut keys: Vec<String> = TRUSTED_KEYS.iter().map(|k| k.to_string()).collect();
    keys.extend(extra.iter().cloned());
    keys
}

fn secret(home: &Home) -> Result<String> {
    let path = home.secret_file();
    if let Ok(text) = std::fs::read_to_string(&path) {
        let text = text.trim().to_string();
        if text.len() == 64 {
            return Ok(text);
        }
    }
    let bytes: [u8; 32] = rand::random();
    let text = hex::encode(bytes);
    std::fs::write(&path, format!("{text}\n"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    }
    Ok(text)
}

async fn run(args: RunArgs, folder: Option<PathBuf>) -> Result<()> {
    let home = Home::locate(args.home.as_deref())?;
    let port = args.port.unwrap_or(PORT);
    let trusted = trusted_keys(&args.trust_key);
    let net = Net::new(home.peer_cache_file());
    let source = Arc::new(match &args.source {
        Some(dir) => Source::Folder { dir: dir.clone() },
        None => Source::Network {
            net: Arc::clone(&net),
            pointer: parse_address(args.pointer.as_deref().unwrap_or(OS_POINTER))?,
        },
    });
    let mode = match folder {
        Some(dir) => Mode::Folder(dir.canonicalize().with_context(|| format!("no folder {}", dir.display()))?),
        None => Mode::Release,
    };
    let kept = match (&mode, home.current()) {
        (Mode::Release, Some(version)) => {
            let refs: Vec<&str> = trusted.iter().map(String::as_str).collect();
            match ReleaseDir::open(&home, &version, &refs) {
                Ok(dir) => {
                    info!("release {version} is on this computer{}", if dir.complete() { "" } else { ", in part" });
                    Some(Arc::new(dir))
                }
                Err(error) => {
                    warn!("the release kept here cannot be used: {error:#}");
                    None
                }
            }
        }
        _ => None,
    };
    if args.host != HOST {
        warn!("listening on {} puts the OS, and every file kept in it, before everyone who can reach this address", args.host);
    }
    let app = Arc::new(App {
        secret: secret(&home)?,
        home: home.clone(),
        port,
        net: Arc::clone(&net),
        source: Arc::clone(&source),
        mode,
        primary: RwLock::new(None),
        pending: RwLock::new(None),
        previous: RwLock::new(Vec::new()),
        start: RwLock::new(None),
        switch: Mutex::new(()),
        helper_update: RwLock::new(HelperUpdate { state: "idle".into(), ..Default::default() }),
        message: RwLock::new(None),
        started: Instant::now(),
        trusted: trusted.clone(),
        self_update: !args.no_self_update && args.source.is_none(),
        check_now: Notify::new(),
    });

    let listener = bind(&args.host, port, args.no_browser).await?;
    let url = format!("http://127.0.0.1:{port}/");
    println!("Autonomi OS is at {url}");
    match &app.mode {
        Mode::Folder(dir) => println!("Serving {} as it is.", dir.display()),
        Mode::Release => {
            println!("Its files are kept in {}.", home.root.display());
            tokio::spawn(updater::run(Arc::clone(&app), kept, StartLimits::default()));
        }
    }
    if !args.no_browser {
        let open_url = url.clone();
        tokio::task::spawn_blocking(move || {
            if let Err(error) = open::that_detached(&open_url) {
                eprintln!("The browser could not be opened ({error}): open {open_url} yourself.");
            }
        });
    }
    println!("Press Ctrl-C to stop.");
    let server = axum::serve(listener, server::router(Arc::clone(&app)));
    tokio::select! {
        result = server => result.context("the server stopped")?,
        _ = tokio::signal::ctrl_c() => println!("\nStopping."),
    }
    app.net.save_peers().await;
    Ok(())
}

async fn bind(host: &str, port: u16, no_browser: bool) -> Result<TcpListener> {
    match TcpListener::bind((host, port)).await {
        Ok(listener) => Ok(listener),
        Err(error) if error.kind() == std::io::ErrorKind::AddrInUse => {
            let url = format!("http://127.0.0.1:{port}/");
            if running_helper(port).await.is_some() {
                println!("Autonomi OS is already running at {url}");
                if !no_browser {
                    let _ = open::that_detached(&url);
                }
                std::process::exit(0);
            }
            bail!(
                "port {port} is taken by another program. Autonomi OS runs only on this port, because \
your browser keeps the OS's files under this address. Stop that program and start again."
            )
        }
        Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => bail!(
            "port {port} cannot be used on this computer ({error}). On Windows, Hyper-V, WSL or Docker \
may have reserved a range of ports that moves at each start: `netsh interface ipv4 show \
excludedportrange protocol=tcp` lists them, and restarting the computer often frees the port."
        ),
        Err(error) => Err(error).with_context(|| format!("cannot listen on {host}:{port}")),
    }
}

async fn running_helper(port: u16) -> Option<serde_json::Value> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(3))
        .build()
        .ok()?;
    let value: serde_json::Value = client
        .get(format!("http://127.0.0.1:{port}/__helper/status"))
        .send()
        .await
        .ok()?
        .json()
        .await
        .ok()?;
    (value.get("name").and_then(|n| n.as_str()) == Some(HELPER_NAME)).then_some(value)
}

fn mb(bytes: u64) -> String {
    format!("{:.1} MB", bytes as f64 / 1_048_576.0)
}

async fn status(port: u16, json: bool) -> Result<()> {
    let Some(value) = running_helper(port).await else {
        bail!("no helper answers on port {port}");
    };
    if json {
        println!("{}", serde_json::to_string_pretty(&value)?);
        return Ok(());
    }
    println!("Autonomi OS helper {} on http://127.0.0.1:{port}/", value["helper"].as_str().unwrap_or("?"));
    println!("Network: {}", value["network"].as_str().unwrap_or("?"));
    let start = value.get("start").filter(|s| !s.is_null());
    if let Some(start) = start {
        let kept = start["kept"].as_str().unwrap_or("?");
        if start["state"].as_str() == Some("updating") {
            println!("Starting: a newer release's first parts are downloading; {kept}, kept on this computer, opens if they take too long.");
        } else {
            println!("Starting: looking for a release newer than {kept}, kept on this computer.");
        }
    }
    if let Some(release) = value.get("release").filter(|r| !r.is_null()) {
        println!(
            "Release {}: {}",
            release["version"].as_str().unwrap_or("?"),
            if release["complete"].as_bool() == Some(true) {
                "complete"
            } else if release["ready"].as_bool() == Some(true) {
                "the OS can open; the rest is downloading"
            } else {
                "downloading"
            }
        );
        if let Some(parts) = release["parts"].as_array() {
            for part in parts {
                println!(
                    "  {:<18} {:<12} {}",
                    part["name"].as_str().unwrap_or("?"),
                    part["state"].as_str().unwrap_or("?"),
                    mb(part["size"].as_u64().unwrap_or(0))
                );
            }
        }
        let packs = &release["packs"];
        println!("  packs: {} of {}", packs["done"].as_u64().unwrap_or(0), packs["total"].as_u64().unwrap_or(0));
    } else if start.is_none() {
        println!("No release on this computer yet.");
    }
    if let Some(update) = value.get("update").filter(|u| !u.is_null()) {
        println!(
            "Update to {} is downloading; it takes the place of the release served once complete.",
            update["version"].as_str().unwrap_or("?")
        );
    }
    let previous: Vec<&str> = value["previous"].as_array().into_iter().flatten().filter_map(|v| v.as_str()).collect();
    if !previous.is_empty() {
        println!("Still served for a tab open on it: {}", previous.join(", "));
    }
    if let Some(message) = value["message"].as_str() {
        println!("{message}");
    }
    Ok(())
}

async fn update(port: u16, home: Option<PathBuf>) -> Result<()> {
    let home = Home::locate(home.as_deref())?;
    let secret = std::fs::read_to_string(home.secret_file())
        .map(|s| s.trim().to_string())
        .context("the helper has not run yet on this computer")?;
    let client = reqwest::Client::new();
    let response = client
        .post(format!("http://127.0.0.1:{port}/__helper/update"))
        .header("x-autonomi-os-secret", secret)
        .send()
        .await
        .context("no helper answers")?;
    println!("{}", response.text().await?.trim());
    Ok(())
}

fn verify(file: &std::path::Path, trust_key: Vec<String>) -> Result<()> {
    let bytes = std::fs::read(file).with_context(|| format!("cannot read {}", file.display()))?;
    let trusted = trusted_keys(&trust_key);
    let refs: Vec<&str> = trusted.iter().map(String::as_str).collect();
    let verified = manifest::verify(&bytes, &refs)?;
    let m = verified.manifest;
    println!("Signed by {} ({} bytes, SHA-256 {})", verified.signer, bytes.len(), verified.sha256);
    println!("{} release {} (serial {}), built {}", m.kind, m.version, m.serial, m.built);
    if m.expires > 0 {
        println!("Expires at unix time {}{}", m.expires, if m.expired() { " (past)" } else { "" });
    }
    if let Some(min) = &m.min_helper {
        println!("Needs helper {min} or newer");
    }
    for part in m.ordered_parts() {
        println!(
            "  {:<18} {:>10} {} {}{}",
            part.name,
            mb(part.size),
            if part.address.is_empty() { "(no address)".to_string() } else { part.address.clone() },
            if part.essential { "essential" } else { "" },
            part.platform.as_ref().map(|p| format!(" {p}")).unwrap_or_default()
        );
    }
    Ok(())
}

async fn fetch(address: &str, output: Option<PathBuf>, home: Option<PathBuf>) -> Result<()> {
    let home = Home::locate(home.as_deref())?;
    let net = Net::new(home.peer_cache_file());
    let xor = parse_address(address)?;
    let out = output.unwrap_or_else(|| PathBuf::from(address));
    let started = Instant::now();
    let size = net.size(&xor).await?;
    println!("{} bytes; downloading to {}", size, out.display());
    let written = net
        .download_file(&xor, &out, |fetched, total| eprintln!("  chunk {fetched} of {total}"))
        .await?;
    let (hash, _) = manifest::sha256_file(&out)?;
    println!("{written} bytes in {:.1} s, SHA-256 {hash}", started.elapsed().as_secs_f64());
    net.save_peers().await;
    Ok(())
}

async fn pointer(address: &str, home: Option<PathBuf>) -> Result<()> {
    let home = Home::locate(home.as_deref())?;
    let net = Net::new(home.peer_cache_file());
    let xor = parse_address(address)?;
    match net.pointer(&xor).await? {
        Some(info) => println!("{}", serde_json::to_string_pretty(&info)?),
        None => println!("No pointer at {address}."),
    }
    net.save_peers().await;
    Ok(())
}

fn paths(home: Option<PathBuf>) -> Result<()> {
    let home = Home::locate(home.as_deref())?;
    println!("Helper {HELPER_VERSION} for {}", manifest::platform_id());
    println!("Folder:   {}", home.root.display());
    println!("Releases: {}", home.releases().display());
    println!(
        "Current:  {}",
        home.current().unwrap_or_else(|| "none yet".to_string())
    );
    println!("Program:  {}", std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default());
    let _ = anyhow!("unused");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use clap::CommandFactory;

    fn parse(args: &[&str]) -> Result<Cli, clap::Error> {
        Cli::try_parse_from(std::iter::once("autonomi-os").chain(args.iter().copied()))
    }

    #[test]
    fn the_command_line_is_well_formed() {
        Cli::command().debug_assert();
    }

    #[test]
    fn options_go_with_run_or_after_a_command() {
        let alone = parse(&["--no-browser", "--home", "h"]).expect("options alone are the run's");
        assert!(alone.command.is_none());
        assert!(alone.run.no_browser);
        assert_eq!(alone.run.home, Some(PathBuf::from("h")));

        let Ok(Cli { command: Some(Command::Run(args)), .. }) = parse(&["run", "--no-browser", "--home", "h"]) else {
            panic!("run takes its options after it");
        };
        assert!(args.no_browser);
        assert_eq!(args.home, Some(PathBuf::from("h")));
    }

    #[test]
    fn options_before_another_command_are_refused() {
        for args in [&["--home", "h", "run"][..], &["--no-browser", "run"], &["--source", "s", "serve-dir", "d"], &["--home", "h", "paths"]] {
            let error = parse(args).err().unwrap_or_else(|| panic!("{args:?} was taken"));
            assert_eq!(error.kind(), clap::error::ErrorKind::ArgumentConflict, "{args:?}");
        }
    }
}
