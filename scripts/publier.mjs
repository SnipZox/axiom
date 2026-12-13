// Usage : npm run publier -- 1.0.3 "Ce qui change"
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync, execFileSync } from 'node:child_process';
const [v, notes = `Version ${v}`] = process.argv.slice(2);
const stop = m => { console.error('\n' + m); process.exit(1) };
if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) stop('Indique un numéro, par exemple : npm run publier -- 1.0.3');
const run = (c, ...a) => execFileSync(c, a, { stdio: 'inherit' });
try { execSync('gh auth status', { stdio: 'ignore' }) } catch { stop('Installe GitHub CLI puis tape : gh auth login') }
for (const f of ['package.json', 'src-tauri/tauri.conf.json']) {
  const j = JSON.parse(readFileSync(f, 'utf8')); j.version = v; writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}
const cargo = 'src-tauri/Cargo.toml';
writeFileSync(cargo, readFileSync(cargo, 'utf8').replace(/^version = ".*"/m, `version = "${v}"`));
execSync('npx tauri build', { stdio: 'inherit' });
run('git', 'add', '-A');
run('git', 'commit', '--allow-empty', '-m', `Axiome ${v}`);
run('git', 'push');
run('gh', 'release', 'create', `v${v}`, `src-tauri/target/release/bundle/nsis/Axiome_${v}_x64-setup.exe`,
  '--repo', 'SnipZox/axiom', '--title', `Axiome ${v}`, '--notes', notes, '--latest');
console.log(`\nAxiome ${v} est en ligne.`);
