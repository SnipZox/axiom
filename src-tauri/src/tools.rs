use serde::{Deserialize, Serialize};
use std::{fs, io::{BufRead, BufReader, Write}, net::{TcpStream, ToSocketAddrs}, path::{Path, PathBuf}, process::{Command, Stdio}, sync::{Arc, Mutex}, time::{Duration, Instant}};
use tauri::{AppHandle, Manager};
type R<T> = Result<T, String>;
fn err<E: ToString>(e: E) -> String { e.to_string() }
fn env(k: &str) -> String { std::env::var(k).unwrap_or_default() }

fn cmd(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(program);
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    c
}
fn run(program: &str, args: &[&str]) -> R<String> {
    let o = cmd(program).args(args).output().map_err(err)?;
    if o.status.success() { Ok(String::from_utf8_lossy(&o.stdout).into_owned()) } else { Err(format!("{program} a refusé l'opération")) }
}
fn data(app: &AppHandle, name: &str) -> R<PathBuf> {
    let d = app.path().app_data_dir().map_err(err)?;
    fs::create_dir_all(&d).map_err(err)?;
    Ok(d.join(name))
}
#[tauri::command]
pub fn log(app: AppHandle, line: String) -> R<()> {
    let mut f = fs::OpenOptions::new().create(true).append(true).open(data(&app, "journal.log")?).map_err(err)?;
    writeln!(f, "{line}").map_err(err)
}
#[tauri::command]
pub fn journal(app: AppHandle) -> String { data(&app, "journal.log").ok().and_then(|p| fs::read_to_string(p).ok()).unwrap_or_default() }
#[tauri::command]
pub fn report(app: AppHandle, text: String) -> R<String> {
    let p = app.path().document_dir().map_err(err)?.join("rapport-axiome.html");
    fs::write(&p, text).map_err(err)?;
    Ok(p.display().to_string())
}

#[tauri::command(async)]
pub fn gpu() -> Option<String> {
    run("nvidia-smi", &["--query-gpu=name,utilization.gpu,temperature.gpu,fan.speed", "--format=csv,noheader"]).ok()
}

#[tauri::command(async)]
pub fn processes() -> Vec<(u32, String, u64)> {
    let mut s = sysinfo::System::new();
    s.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let win = env("WINDIR").to_lowercase();
    let mut v: Vec<_> = s.processes().values()
        .filter(|p| p.pid().as_u32() != std::process::id() && !["msedgewebview2.exe", "sensors.exe", "axiome.exe"].contains(&p.name().to_string_lossy().to_lowercase().as_str()) && p.exe().is_some_and(|e| !win.is_empty() && !e.to_string_lossy().to_lowercase().starts_with(&win)))
        .map(|p| (p.pid().as_u32(), p.name().to_string_lossy().into_owned(), p.memory())).collect();
    v.sort_by(|a, b| b.2.cmp(&a.2));
    v.truncate(60);
    v
}
// Sans /F : demande polie de fermeture, l'application peut proposer d'enregistrer.
#[tauri::command(async)]
pub fn close(pid: u32, name: String) -> R<()> {
    if !processes().iter().any(|p| p.0 == pid && p.1 == name) { return Err("Processus changé ou protégé".into()); }
    run("taskkill", &["/PID", &pid.to_string()]).map(|_| ())
}

#[tauri::command(async)]
pub fn plans() -> R<Vec<(String, String, bool)>> {
    Ok(run("powercfg", &["/list"])?.lines().filter_map(|l| {
        let id = l.split_whitespace().find(|w| w.len() == 36 && w.matches('-').count() == 4)?;
        let name = l.split_once('(')?.1.rsplit_once(')')?.0;
        Some((id.to_string(), name.to_string(), l.trim_end().ends_with('*')))
    }).collect())
}
#[tauri::command(async)]
pub fn set_plan(id: String) -> R<()> {
    if !plans()?.iter().any(|p| p.0 == id) { return Err("Profil inconnu".into()); }
    run("powercfg", &["/setactive", &id]).map(|_| ())
}

fn startup_dirs(app: &AppHandle) -> R<[PathBuf; 2]> {
    let off = data(app, "demarrage-desactive")?;
    fs::create_dir_all(&off).map_err(err)?;
    Ok([Path::new(&env("APPDATA")).join(r"Microsoft\Windows\Start Menu\Programs\Startup"), off])
}
#[tauri::command(async)]
pub fn startup(app: AppHandle) -> R<(Vec<(String, bool)>, String)> {
    let mut items = Vec::new();
    for (i, dir) in startup_dirs(&app)?.iter().enumerate() {
        for f in fs::read_dir(dir).into_iter().flatten().flatten() {
            let n = f.file_name().to_string_lossy().into_owned();
            if n != "desktop.ini" { items.push((n, i == 0)); }
        }
    }
    let mut registry = String::new();
    for hive in ["HKCU", "HKLM"] {
        registry += &run("reg", &["query", &format!(r"{hive}\Software\Microsoft\Windows\CurrentVersion\Run")]).unwrap_or_default();
    }
    Ok((items, registry))
}
#[tauri::command]
pub fn toggle(app: AppHandle, name: String, enabled: bool) -> R<()> {
    if Path::new(&name).file_name().and_then(|n| n.to_str()) != Some(name.as_str()) { return Err("Nom invalide".into()); }
    let [on, off] = startup_dirs(&app)?;
    let (from, to) = if enabled { (on, off) } else { (off, on) };
    if to.join(&name).exists() { return Err("Un fichier du même nom existe déjà".into()); }
    fs::rename(from.join(&name), to.join(&name)).map_err(err)
}

fn size(dir: &Path) -> u64 {
    if stopped() { return 0 }
    fs::read_dir(dir).into_iter().flatten().flatten().map(|e| match e.file_type() {
        Ok(t) if t.is_dir() => size(&e.path()),
        Ok(t) if t.is_file() => e.metadata().map(|m| m.len()).unwrap_or(0),
        _ => 0,
    }).sum()
}
#[tauri::command(async)]
pub fn folders(path: String) -> R<Vec<(String, u64)>> {
    STOP.store(false, std::sync::atomic::Ordering::Relaxed);
    let mut v: Vec<_> = fs::read_dir(path).map_err(err)?.flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .map(|e| (e.path().display().to_string(), size(&e.path()))).collect();
    if stopped() { return Err("Analyse annulée".into()); }
    v.sort_by(|a, b| b.1.cmp(&a.1));
    Ok(v)
}

#[tauri::command(async)]
pub fn latency(host: String) -> R<(u128, u32)> {
    let addr = (host.as_str(), 443).to_socket_addrs().map_err(err)?.next().ok_or("Hôte introuvable")?;
    let times: Vec<u128> = (0..4).filter_map(|_| {
        let t = Instant::now();
        TcpStream::connect_timeout(&addr, Duration::from_secs(2)).ok().map(|_| t.elapsed().as_millis())
    }).collect();
    if times.is_empty() { return Err("Aucune réponse".into()); }
    Ok((times.iter().sum::<u128>() / times.len() as u128, 4 - times.len() as u32))
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Game { name: String, exe: String, plan: Option<String>, appid: Option<String>, image: Option<String>, fav: bool, high: bool, epic: Option<String> }

#[tauri::command]
pub fn games(app: AppHandle) -> Vec<Game> { data(&app, "jeux.json").ok().and_then(|p| fs::read(p).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default() }
#[tauri::command]
pub fn save_games(app: AppHandle, list: Vec<Game>) -> R<()> { fs::write(data(&app, "jeux.json")?, serde_json::to_vec(&list).map_err(err)?).map_err(err) }

fn values(text: &str, key: &str) -> Vec<String> {
    text.lines().filter_map(|l| {
        let p: Vec<&str> = l.split('"').collect();
        (p.len() > 3 && p[1] == key).then(|| p[3].replace("\\\\", "\\"))
    }).collect()
}
fn biggest_exe(dir: &Path, depth: u8, best: &mut (u64, PathBuf)) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if e.file_type().is_ok_and(|t| t.is_dir()) { if depth < 4 { biggest_exe(&p, depth + 1, best) } }
        else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe")) {
            let len = e.metadata().map(|m| m.len()).unwrap_or(0);
            if len > best.0 { *best = (len, p) }
        }
    }
}
#[tauri::command(async)]
pub fn detect() -> Vec<Game> {
    let mut found = Vec::new();
    let steam = run("reg", &["query", r"HKCU\Software\Valve\Steam", "/v", "SteamPath"]).ok()
        .and_then(|o| o.split_once("REG_SZ").map(|x| x.1.trim().to_string()));
    let index = steam.and_then(|s| fs::read_to_string(Path::new(&s).join("steamapps/libraryfolders.vdf")).ok()).unwrap_or_default();
    for lib in values(&index, "path") {
        let apps = Path::new(&lib).join("steamapps");
        for f in fs::read_dir(&apps).into_iter().flatten().flatten().filter(|f| f.path().extension().is_some_and(|x| x == "acf")) {
            let t = fs::read_to_string(f.path()).unwrap_or_default();
            let (Some(name), Some(dir)) = (values(&t, "name").pop(), values(&t, "installdir").pop()) else { continue };
            let mut best = (0, PathBuf::new());
            biggest_exe(&apps.join("common").join(dir), 0, &mut best);
            if best.0 > 0 { found.push(Game { name, exe: best.1.display().to_string(), appid: values(&t, "appid").pop(), ..Default::default() }) }
        }
    }
    let root = epic_data();
    // Le catalogue local d'Epic (JSON en base64) contient les adresses des affiches.
    let catalog: serde_json::Value = fs::read_to_string(root.join(r"Catalog\catcache.bin")).ok()
        .and_then(|t| base64::Engine::decode(&base64::engine::general_purpose::STANDARD, t.trim()).ok())
        .and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    for f in fs::read_dir(root.join("Manifests")).into_iter().flatten().flatten() {
        let text = fs::read_to_string(f.path()).unwrap_or_default();
        let Ok(j) = serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')) else { continue };
        let (Some(name), Some(dir), Some(app)) = (j["DisplayName"].as_str(), j["InstallLocation"].as_str(), j["AppName"].as_str()) else { continue };
        let exe = j["LaunchExecutable"].as_str().unwrap_or_default();
        if !app.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') { continue }
        let image = catalog.as_array().and_then(|a| a.iter().find(|x| x["id"] == j["CatalogItemId"]))
            .and_then(|x| x["keyImages"].as_array())
            .and_then(|k| k.iter().find(|i| i["type"] == "DieselGameBoxTall"))
            .and_then(|i| i["url"].as_str()).map(String::from);
        found.push(Game { name: name.into(), exe: Path::new(dir).join(exe).display().to_string(), epic: Some(app.into()), image, ..Default::default() });
    }
    // Jeux présents dans la liste d'installation mais sans manifeste lisible.
    for (app, dir) in epic_installed() {
        if found.iter().any(|g| g.epic.as_deref() == Some(app.as_str())) || app.starts_with("UE_") || !app.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') { continue }
        let name = Path::new(&dir).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| app.clone());
        found.push(Game { name, exe: dir, epic: Some(app), ..Default::default() });
    }
    // Dernier recours : les dossiers de jeux marqués par Epic (.egstore), sur tous les disques.
    for drive in 'C'..='Z' {
        for base in ["Program Files\\Epic Games", "Epic Games", "Games\\Epic Games"] {
            for dir in fs::read_dir(format!("{drive}:\\{base}")).into_iter().flatten().flatten().map(|e| e.path()) {
                if !dir.join(".egstore").is_dir() { continue }
                let prefix = dir.display().to_string().to_lowercase() + "\\";
                if found.iter().any(|g| g.exe.to_lowercase().starts_with(&prefix)) { continue }
                // Un exécutable à la racine du jeu est préféré ; sinon le plus gros.
                let mut best = (0, PathBuf::new());
                biggest_exe(&dir, 4, &mut best);
                if best.0 == 0 { biggest_exe(&dir, 0, &mut best); }
                if best.0 == 0 { continue }
                let folder = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let name = match folder.as_str() {
                    "FallGuys" => "Fall Guys".into(),
                    "TRDeliveryService" => "Totally Reliable Delivery Service".into(),
                    f if f.starts_with("CrosshairV2") => "Crosshair V2".into(),
                    _ => folder,
                };
                found.push(Game { name, exe: best.1.display().to_string(), ..Default::default() });
            }
        }
    }
    found.retain(|g| g.appid.as_deref() != Some("228980")); // composants Steam, pas un jeu
    found
}
// Lance uniquement un jeu de la bibliothèque, puis restaure le profil d'alimentation.
#[tauri::command]
pub async fn play(app: AppHandle, exe: String, apply: bool) -> R<u64> {
    let game = games(app).into_iter().find(|g| g.exe == exe).ok_or("Jeu absent de la bibliothèque")?;
    // Les jeux Epic passent par leur lanceur ; la session n'est alors pas suivie (durée 0).
    if let Some(id) = &game.epic {
        cmd("explorer").arg(format!("com.epicgames.launcher://apps/{id}?action=launch&silent=true")).spawn().map_err(err)?;
        return Ok(0);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let before = plans().ok().and_then(|p| p.into_iter().find(|x| x.2)).map(|x| x.0);
        let changed = apply && game.plan.is_some();
        if let (true, Some(p)) = (changed, game.plan.clone()) { set_plan(p)?; }
        let start = Instant::now();
        let dir = Path::new(&game.exe).parent().ok_or("Chemin invalide")?;
        let mut command = Command::new(&game.exe);
        #[cfg(windows)]
        if game.high { use std::os::windows::process::CommandExt; command.creation_flags(0x0000_0080); } // priorité élevée
        let result = command.current_dir(dir).spawn().and_then(|mut c| c.wait()).map_err(err);
        if let (true, Some(p)) = (changed, before) { set_plan(p)?; }
        result.map(|_| start.elapsed().as_secs())
    }).await.map_err(err)?
}

// Le programme des capteurs est lancé une seule fois ; on garde sa dernière ligne.
struct Helper { child: std::process::Child, last: Arc<Mutex<String>> }
static HELPER: Mutex<Option<Helper>> = Mutex::new(None);

fn start_helper(exe: PathBuf) -> R<Helper> {
    let mut child = cmd(&exe.to_string_lossy()).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().map_err(err)?;
    let out = child.stdout.take().ok_or("Sortie des capteurs indisponible")?;
    let last = Arc::new(Mutex::new(String::new()));
    let copy = last.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(out).lines().map_while(Result::ok) { *copy.lock().unwrap() = line; }
    });
    Ok(Helper { child, last })
}
#[tauri::command(async)]
pub fn sensors(app: AppHandle) -> R<serde_json::Value> {
    let mut slot = HELPER.lock().map_err(err)?;
    if NO_HELPER.load(std::sync::atomic::Ordering::SeqCst) { return Err("mise à jour en cours".into()); }
    if slot.is_none() {
        *slot = Some(start_helper(app.path().resource_dir().map_err(err)?.join("sensors.exe"))?);
    }
    let helper = slot.as_mut().ok_or("Capteurs indisponibles")?;
    if helper.child.try_wait().map_err(err)?.is_some() { return Err("le programme des capteurs s'est arrêté (antivirus ?). Relance Axiome.".into()); }
    let line = helper.last.lock().map_err(err)?.clone();
    if line.is_empty() { return Err("démarrage en cours".into()); }
    serde_json::from_str(&line).map_err(err)
}
#[tauri::command]
pub fn driver() -> R<()> { Command::new("winget").args(["install", "--id", "namazso.PawnIO", "-e"]).spawn().map(|_| ()).map_err(err) }
#[tauri::command(async)]
pub fn elevate(app: AppHandle) -> R<()> {
    let exe = std::env::current_exe().map_err(err)?;
    let ok = cmd("powershell").env("AXIOME_EXE", exe).args(["-NoProfile", "-Command", "$ErrorActionPreference='Stop'; Start-Process -FilePath $env:AXIOME_EXE -Verb RunAs"]).status().map_err(err)?.success();
    if ok { app.exit(0); Ok(()) } else { Err("Élévation refusée".into()) }
}
#[tauri::command]
pub fn cancel() { STOP.store(true, std::sync::atomic::Ordering::Relaxed) }
pub static STOP: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn stopped() -> bool { STOP.load(std::sync::atomic::Ordering::Relaxed) }

// Icône d'un exécutable, ou image choisie, sous forme de data URL.
#[tauri::command(async)]
pub fn art(path: String) -> R<String> {
    let script = r"$ErrorActionPreference='Stop'; $p=$env:AXIOME_ART; if ($p -like '*.exe') { Add-Type -AssemblyName System.Drawing; $m=New-Object IO.MemoryStream; [Drawing.Icon]::ExtractAssociatedIcon($p).ToBitmap().Save($m,[Drawing.Imaging.ImageFormat]::Png); $b=$m.ToArray() } elseif ($p -match '\.(png|jpe?g|webp)$') { $b=[IO.File]::ReadAllBytes($p) } else { exit 1 }; [Convert]::ToBase64String($b)";
    let o = cmd("powershell").env("AXIOME_ART", path).args(["-NoProfile", "-Command", script]).output().map_err(err)?;
    if !o.status.success() { return Err("Image illisible".into()); }
    Ok(format!("data:image/png;base64,{}", String::from_utf8_lossy(&o.stdout).trim()))
}
#[tauri::command]
pub fn open_settings(page: String) -> R<()> {
    if !["gaming-gamemode", "display-advancedgraphics", "startupapps", "gaming-gamebar"].contains(&page.as_str()) { return Err("Page inconnue".into()); }
    cmd("explorer").arg(format!("ms-settings:{page}")).spawn().map(|_| ()).map_err(err)
}

#[tauri::command]
pub fn open_url(url: String) -> R<()> {
    if !url.starts_with("https://github.com/SnipZox/axiom/") { return Err("Adresse refusée".into()); }
    cmd("explorer").arg(url).spawn().map(|_| ()).map_err(err)
}

// Libère sensors.exe pour que l'installeur puisse le remplacer.
static NO_HELPER: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
#[tauri::command(async)]
pub fn stop_sensors(stop: bool) {
    NO_HELPER.store(stop, std::sync::atomic::Ordering::SeqCst);
    if let Some(mut h) = HELPER.lock().ok().and_then(|mut slot| slot.take()) {
        let _ = h.child.kill();
        let _ = h.child.wait();
    }
}

fn epic_data() -> PathBuf {
    run("reg", &["query", r"HKLM\SOFTWARE\WOW6432Node\Epic Games\EpicGamesLauncher", "/v", "AppDataPath"]).ok()
        .and_then(|o| o.split_once("REG_SZ").map(|x| PathBuf::from(x.1.trim())))
        .unwrap_or_else(|| Path::new(&env("PROGRAMDATA")).join(r"Epic\EpicGamesLauncher\Data"))
}
// Deuxième source : la liste des installations tenue par Epic.
fn epic_installed() -> Vec<(String, String)> {
    let file = Path::new(&env("PROGRAMDATA")).join(r"Epic\UnrealEngineLauncher\LauncherInstalled.dat");
    let text = fs::read_to_string(file).unwrap_or_default();
    let j: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).unwrap_or_default();
    j["InstallationList"].as_array().into_iter().flatten()
        .filter_map(|x| Some((x["AppName"].as_str()?.to_string(), x["InstallLocation"].as_str()?.to_string()))).collect()
}
#[tauri::command(async)]
pub fn epic_diag() -> String {
    let dir = epic_data().join("Manifests");
    let manifests = fs::read_dir(&dir).into_iter().flatten().flatten().filter(|f| f.path().extension().is_some_and(|x| x == "item")).count();
    format!("Dossier : {} ({}), manifestes : {manifests}, liste d'installation : {} entrée(s)", dir.display(), if dir.is_dir() { "trouvé" } else { "absent" }, epic_installed().len())
}

#[derive(Serialize)]
pub struct Pc { os: String, name: String, cpu: String, threads: usize, ram: u64, uptime: u64 }
#[tauri::command(async)]
pub fn pc_info() -> Pc {
    let mut s = sysinfo::System::new();
    s.refresh_cpu_all();
    s.refresh_memory();
    Pc { os: sysinfo::System::long_os_version().unwrap_or_default(), name: sysinfo::System::host_name().unwrap_or_default(),
        cpu: s.cpus().first().map(|c| c.brand().to_string()).unwrap_or_default(), threads: s.cpus().len(), ram: s.total_memory(), uptime: sysinfo::System::uptime() }
}
