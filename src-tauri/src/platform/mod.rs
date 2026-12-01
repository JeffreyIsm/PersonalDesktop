//! Desktop integrations. OS-specific code is isolated behind `cfg` so the app
//! builds on Windows and macOS.
pub mod autostart;
pub mod efficiency;
pub mod fullscreen;
pub mod overlay;
pub mod shell;
pub mod shortcuts;
pub mod tray;
pub mod updater;

/// WebView2 arguments shared by every window. They must be identical across
/// windows (which share one WebView2 environment). Keeps wry's defaults and
/// lets the mascot play sound effects without a prior click. Ignored on macOS.
pub const BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";
