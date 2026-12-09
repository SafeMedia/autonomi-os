
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use ant_core::data::peer_cache::cached_bootstrap_peers;
use ant_core::data::{Client, ClientConfig, DataMap, DownloadEvent, Network, PointerTargetKind, XorName};
use ant_core::network_defaults::bundled_bootstrap_seeds;
use anyhow::{anyhow, bail, Context, Result};
use bytes::Bytes;
use tokio::sync::{mpsc, Mutex, OnceCell, RwLock};
use tokio::time::timeout;
use tracing::{info, warn};

use crate::config::{CONNECT_TIMEOUT_SECS, PART_TIMEOUT_SECS, SMALL_READ_TIMEOUT_SECS};

const DISCOVERED_PEERS: u32 = 16;
const DISCOVERY_WAIT_SECS: u64 = 25;
const NO_PEER_WAIT_SECS: u64 = 45;
const RECONNECT_AFTER_SECS: u64 = 20;
const FEW_PEERS_RETRIES: usize = 3;

#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum NetState {
    Idle,
    Connecting,
    Connected,
    Failed,
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct PointerInfo {
    pub counter: u64,
    pub target: String,
    pub kind: &'static str,
}

pub struct Net {
    client: OnceCell<Arc<Client>>,
    peer_cache: PathBuf,
    state: RwLock<NetState>,
    last_error: RwLock<Option<String>>,
    failed_at: RwLock<Option<Instant>>,
    maps: Mutex<HashMap<XorName, DataMap>>,
}

pub fn parse_address(text: &str) -> Result<XorName> {
    let text = text.trim();
    let text = text.strip_prefix("ant://").unwrap_or(text);
    let bytes = hex::decode(text).map_err(|_| anyhow!("an address is 64 hexadecimal characters"))?;
    let array: [u8; 32] = bytes
        .try_into()
        .map_err(|_| anyhow!("an address is 64 hexadecimal characters"))?;
    Ok(array)
}

pub fn address_hex(address: &XorName) -> String {
    hex::encode(address)
}

impl Net {
    pub fn new(peer_cache: PathBuf) -> Arc<Self> {
        Arc::new(Self {
            client: OnceCell::new(),
            peer_cache,
            state: RwLock::new(NetState::Idle),
            last_error: RwLock::new(None),
            failed_at: RwLock::new(None),
            maps: Mutex::new(HashMap::new()),
        })
    }

    pub async fn state(&self) -> NetState {
        self.state.read().await.clone()
    }

    pub async fn last_error(&self) -> Option<String> {
        self.last_error.read().await.clone()
    }

    pub async fn client(&self) -> Result<Arc<Client>> {
        if let Some(client) = self.client.get() {
            return Ok(Arc::clone(client));
        }
        let client = self
            .client
            .get_or_try_init(|| async {
                if let Some(error) = self.failed_lately().await {
                    return Err(error);
                }
                *self.state.write().await = NetState::Connecting;
                match connect(&self.peer_cache).await {
                    Ok(client) => {
                        *self.state.write().await = NetState::Connected;
                        *self.last_error.write().await = None;
                        *self.failed_at.write().await = None;
                        Ok(client)
                    }
                    Err(error) => {
                        *self.state.write().await = NetState::Failed;
                        *self.last_error.write().await = Some(format!("{error:#}"));
                        *self.failed_at.write().await = Some(Instant::now());
                        Err(error)
                    }
                }
            })
            .await?;
        Ok(Arc::clone(client))
    }

    async fn failed_lately(&self) -> Option<anyhow::Error> {
        let failed_at = (*self.failed_at.read().await)?;
        if failed_at.elapsed() >= Duration::from_secs(RECONNECT_AFTER_SECS) {
            return None;
        }
        let reason = self.last_error.read().await.clone();
        Some(anyhow!(
            "{}",
            reason.unwrap_or_else(|| "the Autonomi network could not be reached".into())
        ))
    }

    pub async fn save_peers(&self) {
        if let Some(client) = self.client.get() {
            client.save_peer_cache().await;
        }
    }

    async fn data_map(&self, client: &Client, address: &XorName) -> Result<DataMap> {
        if let Some(map) = self.maps.lock().await.get(address) {
            return Ok(map.clone());
        }
        let mut attempt = 0;
        let map = loop {
            attempt += 1;
            let result = timeout(
                Duration::from_secs(SMALL_READ_TIMEOUT_SECS),
                client.data_map_fetch(address),
            )
            .await
            .context("fetching the file's data map took too long")?;
            match result {
                Ok(map) => break map,
                Err(error) if attempt <= FEW_PEERS_RETRIES && few_peers(&error) => {
                    warn!("read of {}: {error}; trying again", address_hex(address));
                    tokio::time::sleep(Duration::from_secs(2)).await;
                }
                Err(error) => {
                    return Err(error).with_context(|| format!("no public file at {}", address_hex(address)));
                }
            }
        };
        let map = timeout(
            Duration::from_secs(SMALL_READ_TIMEOUT_SECS),
            client.data_map_resolve_root(&map),
        )
        .await
        .context("resolving the file's data map took too long")?
        .with_context(|| format!("the data map at {} could not be resolved", address_hex(address)))?;
        let mut maps = self.maps.lock().await;
        if maps.len() >= 256 {
            maps.clear();
        }
        maps.insert(*address, map.clone());
        Ok(map)
    }

    pub async fn size(&self, address: &XorName) -> Result<u64> {
        let client = self.client().await?;
        let map = self.data_map(&client, address).await?;
        Ok(map.original_file_size() as u64)
    }

    pub async fn fetch_bytes(&self, address: &XorName, max: usize) -> Result<Bytes> {
        let client = self.client().await?;
        let map = self.data_map(&client, address).await?;
        if map.original_file_size() > max {
            bail!(
                "the file at {} is {} bytes, more than the {max} read here",
                address_hex(address),
                map.original_file_size()
            );
        }
        let bytes = timeout(Duration::from_secs(SMALL_READ_TIMEOUT_SECS), client.data_download(&map))
            .await
            .context("downloading the file took too long")??;
        Ok(bytes)
    }

    pub async fn read_range(&self, address: &XorName, start: u64, length: u64) -> Result<(Bytes, u64)> {
        let client = self.client().await?;
        let map = self.data_map(&client, address).await?;
        let total = map.original_file_size() as u64;
        if start >= total || length == 0 {
            return Ok((Bytes::new(), total));
        }
        let length = length.min(total - start);
        let bytes = timeout(
            Duration::from_secs(SMALL_READ_TIMEOUT_SECS),
            client.data_download_range(&map, start as usize, length as usize),
        )
        .await
        .context("reading the file took too long")??;
        Ok((bytes, total))
    }

    pub async fn download_file(
        &self,
        address: &XorName,
        out: &Path,
        mut on_progress: impl FnMut(u64, u64) + Send + 'static,
    ) -> Result<u64> {
        let client = self.client().await?;
        let map = self.data_map(&client, address).await?;
        let (tx, mut rx) = mpsc::channel::<DownloadEvent>(64);
        let reporter = tokio::spawn(async move {
            while let Some(event) = rx.recv().await {
                if let DownloadEvent::ChunksFetched { fetched, total } = event {
                    on_progress(fetched as u64, total as u64);
                }
            }
        });
        let result = timeout(
            Duration::from_secs(PART_TIMEOUT_SECS),
            client.file_download_with_progress(&map, out, Some(tx)),
        )
        .await;
        let _ = reporter.await;
        let written = result.context("the download took too long")??;
        Ok(written)
    }

    pub async fn pointer(&self, address: &XorName) -> Result<Option<PointerInfo>> {
        let client = self.client().await?;
        let pointer = timeout(Duration::from_secs(SMALL_READ_TIMEOUT_SECS), client.pointer_get(address))
            .await
            .context("reading the pointer took too long")??;
        Ok(pointer.map(|p| {
            let target = p.target();
            PointerInfo {
                counter: p.counter(),
                target: address_hex(&target.address),
                kind: match target.kind() {
                    Some(PointerTargetKind::Chunk) => "chunk",
                    Some(PointerTargetKind::Pointer) => "pointer",
                    None => "unknown",
                },
            }
        }))
    }
}

impl Net {
    pub async fn resolve(&self, address: &XorName) -> Result<Option<PointerInfo>> {
        let client = self.client().await?;
        let result = timeout(Duration::from_secs(SMALL_READ_TIMEOUT_SECS), client.pointer_resolve(address))
            .await
            .context("resolving the pointer took too long")?;
        match result {
            Ok(target) => Ok(Some(PointerInfo {
                counter: 0,
                target: address_hex(&target.address),
                kind: match target.kind() {
                    Some(PointerTargetKind::Chunk) => "chunk",
                    Some(PointerTargetKind::Pointer) => "pointer",
                    None => "unknown",
                },
            })),
            Err(error) => {
                let text = format!("{error:#}").to_ascii_lowercase();
                if text.contains("not found") || text.contains("no pointer") {
                    Ok(None)
                } else {
                    Err(error.into())
                }
            }
        }
    }
}

fn few_peers(error: &ant_core::data::Error) -> bool {
    let text = format!("{error}").to_ascii_lowercase();
    text.contains("insufficient peers") || text.contains("no peers")
}

async fn connect(peer_cache: &Path) -> Result<Arc<Client>> {
    let seeds = bundled_bootstrap_seeds().map_err(|e| anyhow!("{e}"))?;
    let mut peers = seeds.quic;
    if peer_cache.exists() {
        let remembered = cached_bootstrap_peers(peer_cache, 20);
        info!("{} peers remembered from last time", remembered.len());
        peers.extend(remembered);
    }
    if peers.is_empty() {
        bail!("no bootstrap peers are known");
    }
    if let Some(parent) = peer_cache.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    info!("connecting to the Autonomi network through {} peers", peers.len());
    let mut attempt = 0;
    let network = loop {
        attempt += 1;
        let result = timeout(
            Duration::from_secs(CONNECT_TIMEOUT_SECS),
            Network::new_multiaddrs(&peers, false, true),
        )
        .await
        .context("connecting to the Autonomi network took too long")
        .and_then(|r| r.context("the Autonomi network could not be reached"));
        match result {
            Ok(network) => break network,
            Err(error) if attempt < 3 => {
                warn!("connection attempt {attempt} failed: {error:#}; trying again");
                tokio::time::sleep(Duration::from_secs(3)).await;
            }
            Err(error) => return Err(error),
        }
    };
    let node = Arc::clone(network.node());
    let client = Client::from_node_with_peer_cache(
        node.clone(),
        ClientConfig::default(),
        Some(peer_cache.to_path_buf()),
    );
    let started = Instant::now();
    let health = loop {
        let health = client.network_health().await;
        let any = health.connected_peers > 0 || health.routing_table_size > 0;
        let ready = any && (node.is_bootstrapped() || health.routing_table_size >= DISCOVERED_PEERS);
        let waited = started.elapsed();
        if ready
            || (any && waited > Duration::from_secs(DISCOVERY_WAIT_SECS))
            || waited > Duration::from_secs(NO_PEER_WAIT_SECS)
        {
            break health;
        }
        tokio::time::sleep(Duration::from_millis(400)).await;
    };
    if health.connected_peers == 0 && health.routing_table_size == 0 {
        warn!("no peer answered in {:.1} s", started.elapsed().as_secs_f64());
        let _ = timeout(Duration::from_secs(10), node.stop()).await;
        bail!("no peer of the Autonomi network answered");
    }
    info!(
        "connected after {:.1} s: {} peers connected, {} in the routing table",
        started.elapsed().as_secs_f64(),
        health.connected_peers,
        health.routing_table_size
    );
    Ok(Arc::new(client))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_connection_that_failed_lately_is_not_dialed_again_at_once() {
        let net = Net::new(std::env::temp_dir().join("autonomi-os-test-peers.json"));
        *net.last_error.write().await = Some("no peer of the Autonomi network answered".into());
        *net.failed_at.write().await = Some(Instant::now());
        let error = net.client().await.err().unwrap();
        assert_eq!(error.to_string(), "no peer of the Autonomi network answered");
        assert_eq!(net.state().await, NetState::Idle);

        let long_ago = Instant::now().checked_sub(Duration::from_secs(RECONNECT_AFTER_SECS + 1)).unwrap();
        *net.failed_at.write().await = Some(long_ago);
        assert!(net.failed_lately().await.is_none());
    }
}
