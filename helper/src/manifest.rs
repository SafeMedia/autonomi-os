
use std::cmp::Ordering;
use std::io::Read;
use std::path::Path;

use anyhow::{anyhow, bail, Context, Result};
use base64::Engine;
use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::paths::is_safe_name;

pub const FORMAT: &str = "autonomi-os-release/1";
pub const KIND_OS: &str = "os";
pub const KIND_HELPER: &str = "helper";
const ALGORITHM: &str = "ed25519";

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub format: String,
    pub kind: String,
    pub version: String,
    pub serial: u64,
    #[serde(default)]
    pub built: String,
    #[serde(default)]
    pub expires: u64,
    #[serde(default)]
    pub min_helper: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub parts: Vec<Part>,
    #[serde(default)]
    pub packs: Option<PacksRef>,
    pub signature: SignatureBlock,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Part {
    pub name: String,
    #[serde(default)]
    pub address: String,
    pub size: u64,
    pub sha256: String,
    #[serde(default)]
    pub files: u64,
    #[serde(default)]
    pub paths: Vec<String>,
    #[serde(default)]
    pub essential: bool,
    #[serde(default)]
    pub order: u32,
    #[serde(default)]
    pub platform: Option<String>,
    #[serde(default)]
    pub file: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct PacksRef {
    pub index: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SignatureBlock {
    pub algorithm: String,
    pub public_key: String,
    pub signature: String,
}

impl Manifest {
    pub fn is_os(&self) -> bool {
        self.kind == KIND_OS
    }

    pub fn part(&self, name: &str) -> Option<&Part> {
        self.parts.iter().find(|p| p.name == name)
    }

    pub fn ordered_parts(&self) -> Vec<&Part> {
        let mut parts: Vec<&Part> = self.parts.iter().collect();
        parts.sort_by_key(|p| (!p.essential, p.order, p.name.clone()));
        parts
    }

    pub fn build_for(&self, platform: &str) -> Option<&Part> {
        self.parts.iter().find(|p| p.platform.as_deref() == Some(platform))
    }

    pub fn expired(&self) -> bool {
        self.expires > 0 && now_unix() > self.expires
    }
}

pub fn now_unix() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn base64url_decode(text: &str) -> Result<Vec<u8>> {
    base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(text)
        .map_err(|_| anyhow!("not base64url"))
}

pub fn key_fingerprint(public_key: &str) -> Result<String> {
    let raw = base64url_decode(public_key)?;
    if raw.len() != 32 {
        bail!("a public key is 32 bytes");
    }
    let hex = hex::encode(Sha256::digest(&raw));
    Ok([0, 4, 8, 12].iter().map(|&i| &hex[i..i + 4]).collect::<Vec<_>>().join(" "))
}

pub fn canonical_json(value: &Value) -> Result<String> {
    let mut out = String::new();
    write_canonical(value, &mut out)?;
    Ok(out)
}

fn write_canonical(value: &Value, out: &mut String) -> Result<()> {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => {
            if n.is_i64() || n.is_u64() {
                out.push_str(&n.to_string());
            } else {
                bail!("a manifest holds whole numbers only");
            }
        }
        Value::String(s) => out.push_str(&serde_json::to_string(s)?),
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_canonical(item, out)?;
            }
            out.push(']');
        }
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort_by(|a, b| utf16_order(a, b));
            out.push('{');
            for (i, key) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&serde_json::to_string(key)?);
                out.push(':');
                write_canonical(&map[*key], out)?;
            }
            out.push('}');
        }
    }
    Ok(())
}

fn utf16_order(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

pub struct Verified {
    pub manifest: Manifest,
    pub signer: String,
    pub sha256: String,
}

pub fn verify(bytes: &[u8], trusted: &[&str]) -> Result<Verified> {
    let value: Value = serde_json::from_slice(bytes).context("the manifest is not JSON")?;
    let Value::Object(mut map) = value else {
        bail!("the manifest is not a JSON object");
    };
    let Some(Value::Object(sig)) = map.swap_remove("signature") else {
        bail!("the manifest carries no signature");
    };
    let field = |name: &str| -> Result<String> {
        match sig.get(name) {
            Some(Value::String(s)) => Ok(s.clone()),
            _ => bail!("the signature has no {name}"),
        }
    };
    if field("algorithm")? != ALGORITHM {
        bail!("the manifest is not signed with Ed25519");
    }
    let public_key = field("publicKey")?;
    if !trusted.contains(&public_key.as_str()) {
        bail!(
            "the manifest is signed with a key this helper does not trust ({})",
            key_fingerprint(&public_key).unwrap_or_else(|_| "not a key".into())
        );
    }
    let raw_key: [u8; 32] = base64url_decode(&public_key)?
        .try_into()
        .map_err(|_| anyhow!("a public key is 32 bytes"))?;
    let key = VerifyingKey::from_bytes(&raw_key).context("the signing key is not valid")?;
    let raw_sig: [u8; 64] = base64url_decode(&field("signature")?)?
        .try_into()
        .map_err(|_| anyhow!("a signature is 64 bytes"))?;
    let signature = Signature::from_bytes(&raw_sig);
    let canonical = canonical_json(&Value::Object(map))?;
    key.verify_strict(canonical.as_bytes(), &signature)
        .map_err(|_| anyhow!("the manifest's signature does not match its contents"))?;

    let manifest: Manifest =
        serde_json::from_slice(bytes).context("the manifest has not the expected shape")?;
    check_shape(&manifest)?;
    Ok(Verified {
        signer: key_fingerprint(&public_key)?,
        sha256: hex::encode(Sha256::digest(bytes)),
        manifest,
    })
}

fn check_shape(manifest: &Manifest) -> Result<()> {
    if manifest.format != FORMAT {
        bail!("the manifest's format is {}, not {FORMAT}", manifest.format);
    }
    if manifest.kind != KIND_OS && manifest.kind != KIND_HELPER {
        bail!("the manifest's kind is {}, neither os nor helper", manifest.kind);
    }
    if !is_safe_name(&manifest.version) {
        bail!("the version {:?} is not a usable name", manifest.version);
    }
    if manifest.parts.is_empty() {
        bail!("the manifest lists no parts");
    }
    for part in &manifest.parts {
        if !is_safe_name(&part.name) {
            bail!("the part name {:?} is not a usable name", part.name);
        }
        if !is_hex(&part.sha256, 64) {
            bail!("the part {} has no SHA-256", part.name);
        }
        if !part.address.is_empty() && !is_hex(&part.address, 64) {
            bail!("the part {} has no address", part.name);
        }
        if part.size == 0 {
            bail!("the part {} has no size", part.name);
        }
        for path in &part.paths {
            if path.is_empty() || path.starts_with('/') || path.split('/').any(|s| s == "..") {
                bail!("the part {} names a path outside the OS: {path:?}", part.name);
            }
        }
    }
    Ok(())
}

pub fn is_hex(text: &str, len: usize) -> bool {
    text.len() == len && text.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn sha256_file(path: &Path) -> Result<(String, u64)> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    let mut size = 0u64;
    loop {
        let n = file.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
        size += n as u64;
    }
    Ok((hex::encode(hasher.finalize()), size))
}

pub fn platform_id() -> &'static str {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("macos", "aarch64") => "macos-arm64",
        ("macos", "x86_64") => "macos-x64",
        ("windows", "x86_64") => "windows-x64",
        ("windows", "aarch64") => "windows-arm64",
        ("linux", "x86_64") => "linux-x64",
        ("linux", "aarch64") => "linux-arm64",
        _ => "unknown",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_json_sorts_keys_and_drops_whitespace() {
        let value: Value = serde_json::from_str(r#"{"b":[1,{"z":true,"a":"x"}],"a":null}"#).unwrap();
        assert_eq!(canonical_json(&value).unwrap(), r#"{"a":null,"b":[1,{"a":"x","z":true}]}"#);
    }

    #[test]
    fn canonical_json_refuses_fractions() {
        let value: Value = serde_json::from_str(r#"{"a":1.5}"#).unwrap();
        assert!(canonical_json(&value).is_err());
    }

    #[test]
    fn fingerprint_has_four_groups() {
        let fp = key_fingerprint("aoDkDQLvfpFBVvZZ8fsPUVUmmqwsviX6Qye147Y346M").unwrap();
        assert_eq!(fp, "2e7a ad87 8860 aed1");
    }
}
