use chrono::{Local, Utc};
use std::fs::{self, File, OpenOptions};
use std::io::Write;

use super::state::RunSummary;
use super::workspace::Workspace;

type Sink = Box<dyn Fn(&str) + Send + Sync>;

/// Journal d'un passage : lignes gardées pour l'app, copiées dans data/logs/daily.log.
pub struct Logger {
    started_at: chrono::DateTime<Utc>,
    lines: Vec<String>,
    errors: Vec<String>,
    file: Option<File>,
    sink: Option<Sink>,
}

impl Logger {
    pub fn new(ws: &Workspace) -> Self {
        let file = fs::create_dir_all(ws.logs()).ok().and_then(|_| OpenOptions::new().create(true).append(true).open(ws.logs().join("daily.log")).ok());
        Self { started_at: Utc::now(), lines: Vec::new(), errors: Vec::new(), file, sink: None }
    }

    /// Reçoit chaque ligne en direct (pour l'app).
    pub fn with_sink(mut self, sink: impl Fn(&str) + Send + Sync + 'static) -> Self {
        self.sink = Some(Box::new(sink));
        self
    }

    fn write(&mut self, level: &str, msg: &str) {
        let stamped = format!("{} {level} {msg}", Local::now().format("%Y-%m-%d %H:%M:%S"));
        println!("{stamped}");
        if let Some(f) = self.file.as_mut() {
            let _ = writeln!(f, "{stamped}");
        }
        if let Some(sink) = &self.sink {
            sink(&format!("{level} {msg}"));
        }
    }

    pub fn info(&mut self, msg: impl Into<String>) {
        let msg = msg.into();
        self.write("·", &msg);
        self.lines.push(msg);
    }

    /// Un problème qui n'empêche rien (la vidéo part quand même), signalé dans le journal.
    pub fn warn(&mut self, msg: impl Into<String>) {
        let msg = msg.into();
        self.write("!", &msg);
        self.lines.push(format!("Attention : {msg}"));
    }

    pub fn error(&mut self, msg: impl Into<String>) {
        let msg = msg.into();
        self.write("✗", &msg);
        self.lines.push(format!("Erreur : {msg}"));
        self.errors.push(msg);
    }

    pub fn error_count(&self) -> usize {
        self.errors.len()
    }

    pub fn last_error(&self) -> Option<&str> {
        self.errors.last().map(String::as_str)
    }

    pub fn finish(self) -> RunSummary {
        RunSummary { started_at: self.started_at, finished_at: Utc::now(), lines: self.lines, errors: self.errors }
    }
}
