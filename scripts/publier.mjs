// Usage : npm run publier -- 1.0.4 "Ce qui change"
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const REPO = 'SnipZox/axiom';
const [v, notes = `Version ${v}`] = process.argv.slice(2);
const stop = m => { console.error('\nERREUR : ' + m); process.exit(1) };
const run = (c, ...a) => execFileSync(c, a, { stdio: 'inherit' });
const json = (f, edit) => { const j = JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); edit(j); writeFileSync(f, JSON.stringify(j, null, 2) + '\n') };

if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) stop('indique un numéro, par exemple : npm run publier -- 1.0.4');
try { execSync('gh auth status', { stdio: 'ignore' }) } catch { stop('GitHub CLI absent ou non connecté : gh auth login') }
const latest = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`).then(r => r.ok ? r.json() : null);
if (latest && v.localeCompare(latest.tag_name.replace(/^v/, ''), undefined, { numeric: true }) <= 0) stop(`${latest.tag_name} est déjà en ligne : choisis un numéro plus grand.`);

if (!existsSync('axiome.key')) {
  console.log('Création de la clé de signature (sans mot de passe)…');
  execSync('npx tauri signer generate -w axiome.key --ci', { stdio: 'inherit' });
}
try { execSync('git check-ignore -q axiome.key') } catch { stop('axiome.key n’est pas ignorée par Git : vérifie .gitignore (*.key).') }

const password = process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? await new Promise(done => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl.question('Mot de passe de la clé (Entrée si aucun) : ', p => { rl.close(); console.log(); done(p) });
  rl._writeToOutput = () => {};
});

json('package.json', j => j.version = v);
json('src-tauri/tauri.conf.json', j => {
  j.version = v;
  j.plugins = { updater: {
    pubkey: readFileSync('axiome.key.pub', 'utf8').trim(),
    endpoints: [`https://github.com/${REPO}/releases/latest/download/latest.json`],
    windows: { installMode: 'quiet' },
  } };
});
const cargo = 'src-tauri/Cargo.toml';
writeFileSync(cargo, readFileSync(cargo, 'utf8').replace(/^version = ".*"/m, `version = "${v}"`));

execSync('npx tauri build --config src-tauri/release.conf.json', { stdio: 'inherit',
  env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY: readFileSync('axiome.key', 'utf8'), TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password } });

const file = `Axiome_${v}_x64-setup.exe`, path = `src-tauri/target/release/bundle/nsis/${file}`;
if (!existsSync(path + '.sig')) stop('signature absente, rien n’a été publié.');
writeFileSync('latest.json', JSON.stringify({ version: v, notes, platforms: { 'windows-x86_64': {
  signature: readFileSync(path + '.sig', 'utf8').trim(),
  url: `https://github.com/${REPO}/releases/download/v${v}/${file}` } } }, null, 2));

run('git', 'add', '-A');
run('git', 'commit', '--allow-empty', '-m', `Axiome ${v}`);
run('git', 'push');
run('gh', 'release', 'create', `v${v}`, path, 'latest.json', '--repo', REPO, '--title', `Axiome ${v}`, '--notes', notes, '--latest');
console.log(`\nOK : Axiome ${v} est en ligne.`);
