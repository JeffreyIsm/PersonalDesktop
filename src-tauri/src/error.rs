use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

/// Application error type. Serialized to the frontend as `{ kind, message }`.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("file error: {0}")]
    Io(#[from] std::io::Error),
    #[error("invalid data: {0}")]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Validation(String),
    #[error("not found: {0}")]
    NotFound(String),
    #[error("{0}")]
    Tauri(#[from] tauri::Error),
    #[error("{0}")]
    Other(String),
}

impl AppError {
    fn kind(&self) -> &'static str {
        match self {
            AppError::Db(_) => "database",
            AppError::Io(_) => "io",
            AppError::Json(_) => "json",
            AppError::Validation(_) => "validation",
            AppError::NotFound(_) => "notFound",
            AppError::Tauri(_) => "tauri",
            AppError::Other(_) => "other",
        }
    }

    /// What the user sees. Validation messages are written for users already;
    /// everything else gets a plain explanation (the details go to the log).
    pub fn user_message(&self) -> String {
        match self {
            AppError::Validation(m) => m.clone(),
            AppError::NotFound(what) => format!("That {what} doesn't exist anymore. It may have been deleted."),
            AppError::Db(_) => "TickBit couldn't save or load your data. Please try again.".into(),
            AppError::Io(_) => {
                "TickBit couldn't read or write a file. Make sure it isn't open in another app, then try again.".into()
            }
            AppError::Json(_) => "That data couldn't be read. The file may be damaged or not made for TickBit.".into(),
            AppError::Tauri(_) | AppError::Other(_) => "Something went wrong. Please try again.".into(),
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut s = serializer.serialize_struct("AppError", 2)?;
        s.serialize_field("kind", self.kind())?;
        if !matches!(self, AppError::Validation(_)) {
            log::warn!("command failed: {self}");
        }
        s.serialize_field("message", &self.user_message())?;
        s.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;

pub fn invalid(msg: impl Into<String>) -> AppError {
    AppError::Validation(msg.into())
}
