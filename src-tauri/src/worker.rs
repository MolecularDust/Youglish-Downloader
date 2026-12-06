//! Private, newline-delimited JSON over inherited stdio. No listening RPC port.
use super::*;
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    io::Write,
    ops::Deref,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc, OnceLock,
    },
    time::Duration,
};

#[derive(Clone)]
pub struct AppHandle(Arc<Inner>);
struct Inner {
    backend: OnceLock<Backend>,
    root: PathBuf,
    output: Mutex<std::io::Stdout>,
    callbacks: Mutex<HashMap<u64, mpsc::Sender<Result<String, String>>>>,
    sequence: AtomicU64,
    stopping: AtomicBool,
}
pub struct State<'a, T>(&'a T);
impl<T> Clone for State<'_, T> {
    fn clone(&self) -> Self {
        Self(self.0)
    }
}
impl<T> Deref for State<'_, T> {
    type Target = T;
    fn deref(&self) -> &T {
        self.0
    }
}
pub trait Manager {
    fn path(&self) -> Paths;
    fn state<T: 'static>(&self) -> State<'_, T>;
}
pub struct Paths(PathBuf);
impl Paths {
    pub fn app_config_dir(&self) -> Result<PathBuf, String> {
        Ok(self.0.clone())
    }
    pub fn app_cache_dir(&self) -> Result<PathBuf, String> {
        Ok(self.0.join("Cache"))
    }
}
impl Manager for AppHandle {
    fn path(&self) -> Paths {
        Paths(self.0.root.clone())
    }
    fn state<T: 'static>(&self) -> State<'_, T> {
        let backend: &dyn std::any::Any = self.0.backend.get().expect("worker initialized");
        State(backend.downcast_ref().expect("backend state"))
    }
}
pub trait Emitter {
    fn emit(&self, event: &str, payload: impl Serialize) -> Result<(), String>;
}
impl Emitter for AppHandle {
    fn emit(&self, event: &str, payload: impl Serialize) -> Result<(), String> {
        self.send(json!({"event":event,"payload":payload}))
    }
}
impl AppHandle {
    fn send(&self, value: Value) -> Result<(), String> {
        let mut output = self
            .0
            .output
            .lock()
            .map_err(|_| "Worker output unavailable")?;
        serde_json::to_writer(&mut *output, &value).map_err(|_| "Worker output unavailable")?;
        output
            .write_all(b"\n")
            .and_then(|_| output.flush())
            .map_err(|_| "Worker output unavailable".into())
    }
    pub fn cookie_snapshot(&self) -> Result<String, String> {
        self.callback("session_snapshot", Value::Null, Duration::from_secs(15))
    }
    pub fn confirm_overwrite(&self, name: &str) -> Result<String, String> {
        self.callback("confirm_overwrite", json!(name), Duration::from_secs(86400))
    }
    fn callback(&self, command: &str, payload: Value, timeout: Duration) -> Result<String, String> {
        if self.0.stopping.load(Ordering::SeqCst) {
            return Err("Application is closing".into());
        }
        let id = self.0.sequence.fetch_add(1, Ordering::SeqCst);
        let (sender, receiver) = mpsc::channel();
        self.0.callbacks.lock().unwrap().insert(id, sender);
        let result = self
            .send(json!({"callback":id,"command":command,"payload":payload}))
            .and_then(|_| {
                receiver
                    .recv_timeout(timeout)
                    .map_err(|_| "App session unavailable".to_string())?
            });
        self.0.callbacks.lock().unwrap().remove(&id);
        result
    }
}
fn arg<T: serde::de::DeserializeOwned>(args: &Value, key: &str) -> Result<T, String> {
    serde_json::from_value(args[key].clone()).map_err(|_| format!("Invalid {key}"))
}
fn value(v: impl Serialize) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|_| "Invalid worker result".into())
}
async fn dispatch(app: AppHandle, command: &str, args: Value) -> Result<Value, String> {
    let state = app.state::<Backend>();
    match command {
        "get_settings" => value(get_settings(state)),
        "save_settings" => value(save_settings(app.clone(), state, arg(&args, "settings")?)?),
        "installed_browsers" => value(installed_browsers()),
        "player_origin" => value(player_origin(state)),
        "jobs" => value(jobs(state)),
        "clear_completed" => value(clear_completed(state)),
        "control" => value(control(
            app.clone(),
            state,
            arg(&args, "id")?,
            arg(&args, "action")?,
        )?),
        "enqueue" => value(enqueue(app.clone(), state, arg(&args, "request")?).await?),
        "retry" => value(retry(app.clone(), state, arg(&args, "id")?).await?),
        "analyze" => analyze(app.clone(), arg(&args, "url")?, state).await,
        "caption_track" => {
            caption_track(
                app.clone(),
                arg(&args, "url")?,
                arg(&args, "language")?,
                state,
            )
            .await
        }
        "completed_path" => {
            let id: String = arg(&args, "id")?;
            let map = state.jobs.lock().unwrap();
            let job = map.get(&id).ok_or("Unknown download")?;
            if job.state != "completed" || !PathBuf::from(&job.path).is_file() {
                return Err("Completed file is unavailable".into());
            }
            value(&job.path)
        }
        "normalize_url" => value(normalize(&arg::<String>(&args, "url")?)?),
        "playback_url" => value(
            playback_window_url(&arg::<String>(&args, "videoId")?, arg(&args, "start")?)?.as_str(),
        ),
        "youglish_url" => value(
            youglish_test_url(
                &arg::<String>(&args, "phrase")?,
                &arg::<String>(&args, "language")?,
                &arg::<String>(&args, "accent")?,
            )?
            .as_str(),
        ),
        _ => Err("Unsupported desktop command".into()),
    }
}
fn cleanup(app: &AppHandle) {
    let state = app.state::<Backend>();
    if let Some(pid) = *state.analyzer.lock().unwrap_or_else(|e| e.into_inner()) {
        if pid != 0 {
            let _ = platform::signal(pid, "cancel");
        }
    }
    for job in state
        .jobs
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .values()
    {
        if job.pid != 0 {
            let _ = platform::signal(job.pid, "cancel");
        }
    }
}
pub fn run() -> Result<(), String> {
    let root = std::env::var_os("YOUGLISH_WORKER_DATA")
        .map(PathBuf::from)
        .ok_or("Missing worker data directory")?;
    std::fs::create_dir_all(&root).map_err(|_| "Cannot create worker data directory")?;
    let app = AppHandle(Arc::new(Inner {
        backend: OnceLock::new(),
        root,
        output: Mutex::new(std::io::stdout()),
        callbacks: Mutex::new(HashMap::new()),
        sequence: AtomicU64::new(1),
        stopping: AtomicBool::new(false),
    }));
    diagnostics::initialize(app.0.root.join("Diagnostics"));
    let settings = std::fs::read(settings_path(&app)?)
        .ok()
        .and_then(|b| serde_json::from_slice::<Settings>(&b).ok())
        .unwrap_or_default();
    if let Ok(dir) = session::dir(&app) {
        session::sweep_stale(&dir);
    }
    platform::set_cache_dir(app.0.root.join("Cache/yt-dlp"));
    if !settings.destination.is_empty() {
        download_files::sweep_stale(std::path::Path::new(&settings.destination));
    }
    let jobs = Arc::new(Mutex::new(HashMap::new()));
    let (sender, receiver) = mpsc::channel();
    let backend = Backend {
        settings: Mutex::new(settings),
        jobs: jobs.clone(),
        origin: player::start()?,
        sender,
        analyzer: Arc::new(Mutex::new(None)),
        metadata: Arc::new(metadata::MetadataCache::default()),
    };
    app.0
        .backend
        .set(backend)
        .map_err(|_| "Worker already initialized")?;
    let handle = app.clone();
    let queue = std::thread::spawn(move || {
        let mut finished = None;
        while !handle.0.stopping.load(Ordering::SeqCst) {
            let Ok((id, settings)) = receiver.recv_timeout(Duration::from_millis(100)) else {
                continue;
            };
            while !handle.0.stopping.load(Ordering::SeqCst) {
                if !jobs
                    .lock()
                    .unwrap()
                    .get(&id)
                    .is_some_and(|j| j.state != "canceled")
                {
                    break;
                }
                let remaining = cooldown_seconds(finished.map(|t: std::time::Instant| t.elapsed()));
                if remaining == 0 {
                    run_job(&handle, &jobs, &id, settings);
                    finished = Some(std::time::Instant::now());
                    break;
                }
                update(&handle, &jobs, &id, |j| {
                    j.state = "cooldown".into();
                    j.message =
                        format!("Cooling down — next download starts in {remaining} seconds.");
                });
                std::thread::sleep(Duration::from_millis(200));
            }
        }
    });
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .build()
        .map_err(|_| "Cannot start worker runtime")?;
    app.send(json!({"ready":true}))?;
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        // Pipes are private, but reject malformed or oversized envelopes without echoing their contents.
        if line.len() > 2 * 1024 * 1024 {
            break;
        }
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if let Some(id) = message["callbackResult"].as_u64() {
            if let Some(sender) = app.0.callbacks.lock().unwrap().remove(&id) {
                let result = if message["error"].is_string() {
                    Err(message["error"].as_str().unwrap().to_string())
                } else {
                    message["result"]
                        .as_str()
                        .map(str::to_string)
                        .ok_or("App session unavailable".into())
                };
                let _ = sender.send(result);
            }
            continue;
        }
        let Some(id) = message["id"].as_u64() else {
            continue;
        };
        let Some(command) = message["command"].as_str().map(str::to_string) else {
            continue;
        };
        let handle = app.clone();
        runtime.spawn(async move {
            let result = dispatch(handle.clone(), &command, message["args"].clone()).await;
            let response = match result {
                Ok(result) => json!({"id":id,"result":result}),
                Err(error) => json!({"id":id,"error":error}),
            };
            let _ = handle.send(response);
        });
    }
    app.0.stopping.store(true, Ordering::SeqCst);
    app.0.callbacks.lock().unwrap().clear();
    platform::shutdown_media();
    cleanup(&app);
    let _ = queue.join();
    runtime.shutdown_timeout(Duration::from_secs(5));
    cleanup(&app);
    if let Ok(dir) = session::dir(&app) {
        session::remove_own(&dir);
    }
    download_files::remove_all_active();
    Ok(())
}
