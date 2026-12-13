# Axiome (Tauri)
Capteurs : LibreHardwareMonitorLib 0.9.6 (MPL-2.0), dans `sensors/`. Nécessite le SDK .NET 10 pour compiler.
Prérequis : Node.js, Rust (https://rustup.rs) et « Build Tools pour Visual Studio » avec le développement C++.

    npm install
    npx tauri build

Installeur : src-tauri\target\release\bundle\nsis\Axiome_1.0.0_x64-setup.exe

## Publier une nouvelle version
    npm run publier -- 1.0.3 "Ce qui change"
Nécessite Git et GitHub CLI (`gh auth login`).
