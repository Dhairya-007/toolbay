//! Native side of the desktop app.
//!
//! The web build is the entire UI; this adds only what a browser tab cannot do:
//!
//!   * read and write arbitrary paths the user picked, so a whole folder can be
//!     processed in place rather than dragged in and downloaded back out;
//!   * stream large files from disk instead of holding them in tab memory.
//!
//! Deliberately NOT here: any network capability. The app makes no outbound
//! request of its own, which is the claim the README makes, so there is no HTTP
//! client in the dependency tree to contradict it. The one exception is the
//! Anthropic endpoint the UI may call for agent planning, which goes through
//! the webview's own fetch and is allow-listed in the CSP - so it is visible in
//! the config rather than hidden in Rust.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
pub struct FolderEntry {
    name: String,
    path: String,
    size: u64,
    extension: String,
}

/// Extensions the tools can actually open. Used to filter a folder scan so the
/// user is not offered a .DS_Store to compress.
const MEDIA_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "avif", "gif", "bmp", "tif", "tiff", "heic", "heif", "svg",
    "mp4", "mov", "webm", "mkv", "avi", "m4v", "wmv", "flv",
];

/// List media files in a folder.
///
/// Non-recursive by default: recursing into a home directory by accident would
/// be slow and surprising, and the caller can ask for subfolders explicitly.
#[tauri::command]
fn list_media(folder: String, recursive: bool) -> Result<Vec<FolderEntry>, String> {
    let root = PathBuf::from(&folder);
    if !root.is_dir() {
        return Err(format!("{folder} is not a folder"));
    }

    let mut out = Vec::new();
    collect(&root, recursive, 0, &mut out).map_err(|e| e.to_string())?;
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

fn collect(
    dir: &Path,
    recursive: bool,
    depth: u8,
    out: &mut Vec<FolderEntry>,
) -> std::io::Result<()> {
    // A hard depth cap, so a symlink loop cannot hang the app.
    if depth > 6 {
        return Ok(());
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue, // unreadable entry - skip rather than abort the scan
        };

        if meta.is_dir() {
            if recursive {
                let _ = collect(&path, recursive, depth + 1, out);
            }
            continue;
        }

        let extension = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        if !MEDIA_EXTENSIONS.contains(&extension.as_str()) {
            continue;
        }

        out.push(FolderEntry {
            name: entry.file_name().to_string_lossy().into_owned(),
            path: path.to_string_lossy().into_owned(),
            size: meta.len(),
            extension,
        });
    }
    Ok(())
}

/// Write processed bytes next to their source, or into a chosen output folder.
///
/// Refuses to overwrite silently: the UI decides, and the default is to add a
/// suffix. Losing someone's only copy of a photo to a tool that was supposed
/// to help is the worst outcome this app could have.
#[tauri::command]
fn write_output(path: String, bytes: Vec<u8>, overwrite: bool) -> Result<String, String> {
    let target = PathBuf::from(&path);

    if target.exists() && !overwrite {
        return Err(format!(
            "{} already exists. Pass overwrite, or choose a different name.",
            target.display()
        ));
    }

    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    }

    fs::write(&target, bytes).map_err(|e| format!("Could not write {}: {e}", target.display()))?;
    Ok(target.to_string_lossy().into_owned())
}

/// Read a file the user selected. Returns raw bytes for the engines to process.
#[tauri::command]
fn read_file(path: String) -> Result<Vec<u8>, String> {
    fs::read(&path).map_err(|e| format!("Could not read {path}: {e}"))
}

/// Report which native accelerators are present, so the UI can say so honestly
/// rather than promising native speed it cannot deliver.
#[derive(Serialize)]
pub struct Capabilities {
    ffmpeg: bool,
    ffmpeg_path: Option<String>,
    platform: String,
}

#[tauri::command]
fn capabilities() -> Capabilities {
    let candidates: &[&str] = if cfg!(target_os = "windows") {
        &["ffmpeg.exe"]
    } else {
        &[
            "/opt/homebrew/bin/ffmpeg",
            "/usr/local/bin/ffmpeg",
            "/usr/bin/ffmpeg",
        ]
    };

    let found = candidates.iter().find(|p| Path::new(p).exists());

    Capabilities {
        ffmpeg: found.is_some(),
        ffmpeg_path: found.map(|p| (*p).to_string()),
        platform: std::env::consts::OS.to_string(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            list_media,
            write_output,
            read_file,
            capabilities
        ])
        .run(tauri::generate_context!())
        .expect("error while running Toolbay");
}
