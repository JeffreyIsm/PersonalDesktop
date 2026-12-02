//! Feature modules. Each owns its model, repository and commands and only
//! reaches into another feature through that feature's public repo/model API.
//!
//! Future modules (notes, calendar, ai, automation) slot in here alongside the
//! existing ones; see docs/ARCHITECTURE.md.
pub mod calendar;
pub mod daily;
pub mod history;
pub mod mascots;
pub mod reminders;
pub mod routines;
pub mod settings;
pub mod tasks;
