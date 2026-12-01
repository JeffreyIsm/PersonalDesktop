//! Keeps TickBit out of the way of games and heavy apps.
//!
//! - Below-normal process priority: when anything else wants the CPU, it wins.
//!   WebView2 helper processes are children of this process and inherit it.
//! - Windows 11 "Efficiency mode" (EcoQoS) while no window is open: the OS may
//!   run TickBit on efficiency cores at low clock speeds.

#[cfg(windows)]
mod imp {
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, ProcessPowerThrottling, SetPriorityClass, SetProcessInformation, BELOW_NORMAL_PRIORITY_CLASS,
        PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
    };

    pub fn init() {
        unsafe {
            SetPriorityClass(GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS);
        }
        set_background(true);
    }

    /// `true` while TickBit has no visible UI (tray only).
    pub fn set_background(on: bool) {
        let state = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask: if on { PROCESS_POWER_THROTTLING_EXECUTION_SPEED } else { 0 },
        };
        unsafe {
            SetProcessInformation(
                GetCurrentProcess(),
                ProcessPowerThrottling,
                &state as *const _ as *const core::ffi::c_void,
                std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
            );
        }
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn init() {}
    pub fn set_background(_on: bool) {}
}

pub use imp::{init, set_background};
