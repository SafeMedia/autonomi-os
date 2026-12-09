
pub const PORT: u16 = 27156;

pub const HOST: &str = "127.0.0.1";

pub const OS_POINTER: &str = "2db10533649db85ad6cc788b2d3e139ded83a2d10b49d06ec3ae8867e85578b5";

pub const HELPER_POINTER: &str = "c55f6ed875d7aa61d61da60885a678d3d6c06438a9997c5d898536a19cb2a003";

pub const TRUSTED_KEYS: &[&str] = &[
    "aoDkDQLvfpFBVvZZ8fsPUVUmmqwsviX6Qye147Y346M",
    "nvZ81WHYpT40UxyzzLcf4XIFtNkJWJlaCJnBcNHvLHM",
];

pub const HELPER_VERSION: &str = env!("CARGO_PKG_VERSION");

pub const HELPER_NAME: &str = "autonomi-os";

pub const PART_WAIT_SECS: u64 = 90;

pub const CONNECT_TIMEOUT_SECS: u64 = 75;

pub const SMALL_READ_TIMEOUT_SECS: u64 = 120;

pub const PART_TIMEOUT_SECS: u64 = 40 * 60;

pub const UPDATE_CHECK_INTERVAL_SECS: u64 = 6 * 60 * 60;

pub const START_CHECK_SECS: u64 = 15;

pub const START_ESSENTIAL_SECS: u64 = 150;

pub const MAX_MANIFEST_BYTES: usize = 1024 * 1024;

pub const GATEWAY_RANGE_BYTES: usize = 4 * 1024 * 1024;
