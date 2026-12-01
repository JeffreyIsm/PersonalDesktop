//! Desktop integrations. OS-specific code is isolated behind `cfg` so the app
//! builds on Windows and macOS.
pub mod autostart;
pub mod fullscreen;
pub mod overlay;
pub mod shell;
pub mod shortcuts;
pub mod tray;
