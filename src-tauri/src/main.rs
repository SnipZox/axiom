#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod tools;
use serde::Serialize;
use tools::*;
use std::{fs, path::{Path, PathBuf}, sync::Mutex, time::{Duration, SystemTime}};
use sysinfo::{Disks, System};
use tauri::State;

#[derive(Default)]
struct App { sys: Mutex<System>, found: Mutex<Vec<(PathBuf, u64)>> }

#[derive(Serialize)]
struct Stats { cpu: f32, ram_used: u64, ram_total: u64, disks: Vec<(String, u64, u64)>, procs: Vec<(String, u64)> }

#[tauri::command(async)]
fn stats(app: State<App>) -> Stats {
    let mut s = app.sys.lock().unwrap();
    s.refresh_cpu_usage();
    s.refresh_memory();
    s.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let mut procs: Vec<_> = s.processes().values().filter(|p| p.thread_kind().is_none())
        .map(|p| (p.name().to_string_lossy().into_owned(), p.memory())).collect();
    procs.sort_by(|a, b| b.1.cmp(&a.1));
    procs.truncate(6);
    let disks = Disks::new_with_refreshed_list().iter()
        .map(|d| (d.mount_point().display().to_string(), d.available_space(), d.total_space())).collect();
    Stats { cpu: s.global_cpu_usage(), ram_used: s.used_memory(), ram_total: s.total_memory(), disks, procs }
}

fn old(m: &fs::Metadata) -> bool {
    m.modified().ok().and_then(|t| SystemTime::now().duration_since(t).ok()).is_some_and(|d| d > Duration::from_secs(86_400))
}

// Les liens et jonctions ne sont jamais suivis.
fn walk(dir: &Path, out: &mut Vec<(PathBuf, u64)>) {
    if stopped() { return }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let Ok(kind) = e.file_type() else { continue };
        if kind.is_symlink() { continue }
        if kind.is_dir() { walk(&e.path(), out) }
        else if let Ok(m) = e.metadata() { if old(&m) { out.push((e.path(), m.len())) } }
    }
}

#[tauri::command(async)]
fn scan(app: State<App>, windows: bool) -> Vec<(String, u64)> {
    STOP.store(false, std::sync::atomic::Ordering::Relaxed);
    let mut found = Vec::new();
    for root in roots(windows) { walk(&root, &mut found); }
    if stopped() { found.clear(); }
    let view = found.iter().map(|(p, s)| (p.display().to_string(), *s)).collect();
    *app.found.lock().unwrap() = found;
    view
}

fn roots(windows: bool) -> Vec<PathBuf> {
    let mut v = vec![std::env::temp_dir()];
    if windows { if let Ok(w) = std::env::var("WINDIR") { v.push(Path::new(&w).join("Temp")); } }
    v
}

// Ne supprime que la liste issue de la dernière analyse : l'interface ne fournit aucun chemin.
#[tauri::command(async)]
fn clean(app: State<App>) -> (u32, u64, u32) {
    let allowed: Vec<PathBuf> = roots(true).iter().filter_map(|r| r.canonicalize().ok()).collect();
    let (mut done, mut freed, mut errors) = (0, 0, 0);
    for (path, _) in std::mem::take(&mut *app.found.lock().unwrap()) {
        let inside = path.parent().and_then(|p| p.canonicalize().ok()).is_some_and(|p| allowed.iter().any(|r| p.starts_with(r)));
        match fs::symlink_metadata(&path) {
            Ok(m) if inside && m.is_file() && old(&m) => match fs::remove_file(&path) {
                Ok(()) => { done += 1; freed += m.len() }
                Err(_) => errors += 1,
            },
            _ => errors += 1,
        }
    }
    (done, freed, errors)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(App::default())
        .invoke_handler(tauri::generate_handler![stats, scan, clean, tools::log, journal, report, gpu, processes, close, plans, set_plan, startup, toggle, folders, latency, games, save_games, detect, play, sensors, driver, elevate, cancel, art, open_settings, open_url, stop_sensors, epic_diag, pc_info])
        .run(tauri::generate_context!())
        .expect("impossible de démarrer Axiome");
}
