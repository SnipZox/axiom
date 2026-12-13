# Axiome : guide

## 1. Installer les outils (une seule fois)
| Outil | Vérifier dans le terminal |
|---|---|
| Node.js | `node -v` |
| Rust (rustup.rs) | `cargo -V` |
| Build Tools Visual Studio, « développement C++ » | (le build le signale) |
| SDK .NET 10 | `dotnet --version` |
| Git | `git --version` |
| GitHub CLI (`winget install --id GitHub.cli -e`) | `gh --version` |

Puis : `gh auth login` et, dans le dossier du projet, `npm install`.

## 2. Publier une version (à chaque fois)
    npm run publier -- 1.0.4 "Ce qui change"

Le numéro doit être plus grand que celui en ligne. La commande demande le mot de passe de la clé
(la saisie reste invisible), compile, signe, crée `latest.json`, envoie le code et crée la release.
C'est fini quand tu vois `OK : Axiome ... est en ligne.`

## 3. Première fois avec ce système
Les applications déjà installées ne savent pas se mettre à jour.
1. Publie une version (par exemple 1.0.4).
2. Désinstalle Axiome, puis installe le `setup.exe` de cette release.
3. Teste : publie 1.0.5, ouvre ta 1.0.4, clique sur « Mettre à jour ».
4. Vérifie que la version dans Paramètres est 1.0.5.

## 4. La clé
- `axiome.key` : secrète. Ne la partage jamais, garde une copie hors du PC.
- `axiome.key.pub` : publique, copiée automatiquement dans l'application.
- Clé ou mot de passe perdu : supprime les deux fichiers, publie (une clé est recréée).
  Chaque utilisateur devra alors réinstaller une fois à la main.

## 5. Quel fichier modifier ?
| Je veux changer | Fichier |
|---|---|
| Textes et pages | `ui/index.html` |
| Couleurs, tailles, animations | `ui/style.css` |
| Accueil, nettoyage, écran de mise à jour | `ui/main.js` |
| Jeux, processus, alimentation, débit, rapport | `ui/tools.js` |
| Graphique, capteurs, recherche, anglais | `ui/extra.js` |
| Pseudo et paramètres | `ui/pro.js` |
| Nettoyage et mesures (moteur) | `src-tauri/src/main.rs` |
| Jeux et fonctions Windows (moteur) | `src-tauri/src/tools.rs` |
| Températures, ventilateurs | `sensors/Program.cs` |
| Nom, taille de fenêtre, sécurité | `src-tauri/tauri.conf.json` |
| Icône | `src-tauri/icons/` et `ui/logo.png` |
| Publication (nom du dépôt : `REPO`) | `scripts/publier.mjs` |

Ne modifie pas les numéros de version à la main. `node_modules`, `target` et `bin` sont générés.

Essayer sans publier : `npm run dev`. Créer un installeur sans publier : `npm run build`.

## 6. En cas de problème
| Message | Solution |
|---|---|
| `gh` non reconnu | Ferme et rouvre VS Code |
| Mauvais mot de passe au build | Relance ; si oublié, voir section 4 |
| « déjà en ligne » | Choisis un numéro plus grand |
| Aucune mise à jour proposée | La version installée est déjà la dernière |
| Vérification impossible | Ouvre https://github.com/SnipZox/axiom/releases/latest/download/latest.json |
| Erreur de signature | La clé a changé : réinstalle à la main une fois |
| Échec après publication partielle | Recommence avec le numéro suivant |
