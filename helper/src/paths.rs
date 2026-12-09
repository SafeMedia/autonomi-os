
use std::path::{Path, PathBuf};

use anyhow::{Context, Result};

#[derive(Clone, Debug)]
pub struct Home {
    pub root: PathBuf,
}

impl Home {
    pub fn locate(override_dir: Option<&Path>) -> Result<Self> {
        let root = if let Some(dir) = override_dir {
            dir.to_path_buf()
        } else if let Some(dir) = std::env::var_os("AUTONOMI_OS_HOME") {
            PathBuf::from(dir)
        } else {
            let base = directories::BaseDirs::new()
                .context("no home folder is known for this user")?;
            let folder = if cfg!(target_os = "linux") { "autonomi-os" } else { "Autonomi OS" };
            base.data_local_dir().join(folder)
        };
        std::fs::create_dir_all(&root)
            .with_context(|| format!("cannot create the helper's folder {}", root.display()))?;
        Ok(Self { root })
    }

    pub fn releases(&self) -> PathBuf {
        self.root.join("releases")
    }

    pub fn release(&self, version: &str) -> PathBuf {
        self.releases().join(version)
    }

    pub fn current_file(&self) -> PathBuf {
        self.root.join("current")
    }

    pub fn seen_file(&self) -> PathBuf {
        self.root.join("seen.json")
    }

    pub fn secret_file(&self) -> PathBuf {
        self.root.join("secret")
    }

    pub fn install_file(&self) -> PathBuf {
        self.root.join("install.json")
    }

    pub fn helper_dir(&self) -> PathBuf {
        self.root.join("helper")
    }

    pub fn peer_cache_file(&self) -> PathBuf {
        self.root.join("peers").join("cache.json")
    }

    pub fn current(&self) -> Option<String> {
        let text = std::fs::read_to_string(self.current_file()).ok()?;
        let version = text.trim();
        if version.is_empty() || !is_safe_name(version) {
            return None;
        }
        self.release(version).join("manifest.json").exists().then(|| version.to_string())
    }

    pub fn set_current(&self, version: &str) -> Result<()> {
        let tmp = self.root.join("current.tmp");
        std::fs::write(&tmp, format!("{version}\n"))?;
        std::fs::rename(&tmp, self.current_file())?;
        Ok(())
    }
}

pub fn is_safe_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('.')
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-' || b == b'_')
}
