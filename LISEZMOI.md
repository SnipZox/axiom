# Axiome (Tauri)
Capteurs : LibreHardwareMonitorLib 0.9.6 (MPL-2.0), dans `sensors/`. Nécessite le SDK .NET 10 pour compiler.
Prérequis : Node.js, Rust (https://rustup.rs) et « Build Tools pour Visual Studio » avec le développement C++.

    npm install
    npx tauri build

Installeur : src-tauri\target\release\bundle\nsis\Axiome_1.0.0_x64-setup.exe

## Mises à jour
1. Une fois : `npx tauri signer generate -w axiome.key`. Copier le contenu de `axiome.key.pub` dans `pubkey`
   (tauri.conf.json) et remplacer TON-PSEUDO. Ne jamais publier ni perdre `axiome.key`.
2. Pour chaque version : augmenter `version` dans tauri.conf.json, puis dans PowerShell :

       $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content axiome.key -Raw
       $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "ton mot de passe"
       npx tauri build --config src-tauri/release.conf.json

3. Créer une Release GitHub publique avec l'installeur et un fichier latest.json :

       { "version": "1.0.1", "notes": "Nouveautés", "platforms": { "windows-x86_64": {
         "signature": "contenu du fichier .sig", "url": "lien direct vers le -setup.exe" } } }
