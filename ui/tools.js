const dlg = window.__TAURI__.dialog;
const ask = m => dlg.ask(m, { title: 'Axiome', kind: 'warning' });
const note = t => { $('msg').textContent = t };
const log = line => invoke('log', { line: new Date().toLocaleString() + '  ' + line });
const safe = fn => async () => { try { await fn() } catch (e) { note('Erreur : ' + e) } };
const btn = (text, fn) => Object.assign(document.createElement('button'), { textContent: text, onclick: safe(fn) });
const row = (text, ...buttons) => { const li = document.createElement('li'); li.append(Object.assign(document.createElement('span'), { textContent: text }), ...buttons); return li };
const fill = (id, rows) => $(id).replaceChildren(...rows);
const mo = n => (n / 1048576).toFixed(0) + ' Mo';

async function procs() {
  fill('pList', (await invoke('processes')).map(([pid, name, m]) => row(`${name}  ${mo(m)}`, btn('Fermer', async () => {
    if (!await ask(`Demander la fermeture de ${name} ?`)) return;
    await invoke('close', { pid, name }); log('Fermeture demandée : ' + name); procs();
  }))));
}
async function power() {
  fill('aList', (await invoke('plans')).map(([id, name, on]) => row((on ? '● ' : '○ ') + name, btn('Activer', async () => {
    if (!await ask(`Activer « ${name} » ? Le bruit, la consommation et l'autonomie peuvent changer.`)) return;
    await invoke('set_plan', { id }); log('Alimentation : ' + name); power();
  }))));
}
async function boot() {
  const [items, registry] = await invoke('startup');
  fill('sList', items.map(([name, enabled]) => row(`${enabled ? 'Activé' : 'Désactivé'} : ${name}`, btn(enabled ? 'Désactiver' : 'Réactiver', async () => {
    if (!await ask(`${enabled ? 'Désactiver' : 'Réactiver'} ${name} au démarrage ? Action réversible.`)) return;
    await invoke('toggle', { name, enabled }); log('Démarrage : ' + name); boot();
  }))));
  $('reg').textContent = registry || 'Aucune entrée lisible.';
}
const arts = {};
async function library() {
  const all = await invoke('games'), q = $('search').value.toLowerCase();
  const save = async () => { await invoke('save_games', { list: all }); library() };
  const pick = async (name, extensions) => dlg.open({ filters: [{ name, extensions }] });
  const shown = all.filter(g => g.name.toLowerCase().includes(q)).sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name));
  fill('gList', shown.map(g => {
    const card = document.createElement('figure'), img = new Image(), menu = document.createElement('div');
    const icon = async () => { img.className = 'icon'; try { img.src = arts[g.exe] ??= await invoke('art', { path: g.exe }) } catch { img.src = 'logo.png' } };
    if (g.image?.startsWith('https:')) { img.onerror = () => { img.onerror = null; icon() }; img.src = g.image }
    else if (g.image) invoke('art', { path: g.image }).then(u => img.src = u, icon);
    else if (g.appid) {
      const base = `https://cdn.cloudflare.steamstatic.com/steam/apps/${encodeURIComponent(g.appid)}/`;
      img.onerror = () => { img.onerror = () => { img.onerror = null; icon() }; img.className = 'icon wide'; img.src = base + 'header.jpg' };
      img.src = base + 'library_600x900.jpg';
    }
    else icon();
    const toggle = k => async () => { g[k] = !g[k]; await save() };
    menu.className = 'menu'; menu.hidden = true;
    menu.append(
      btn('Changer l’image', async () => { const p = await pick('Image', ['png', 'jpg', 'jpeg', 'webp']); if (p) { g.image = p; await save() } }),
      btn('Corriger le chemin', async () => { const p = await pick('Jeu', ['exe']); if (p) { g.exe = p; await save() } }),
      btn(g.high ? '✓ Priorité élevée' : 'Priorité élevée', toggle('high')),
      btn(g.plan ? '✓ Alimentation liée' : 'Lier l’alimentation active', async () => { g.plan = g.plan ? null : (await invoke('plans')).find(p => p[2])?.[0] ?? null; await save() }),
      btn('Retirer', async () => { if (await ask(`Retirer ${g.name} ? Le jeu reste installé.`)) { all.splice(all.indexOf(g), 1); await save() } }));
    const heart = btn(g.fav ? '♥' : '♡', toggle('fav')); heart.className = 'fav';
    const more = btn('⋯', async () => { menu.hidden = !menu.hidden }); more.className = 'more';
    const go_ = btn('▶  Jouer', () => play(g)); go_.className = 'play';
    card.onmouseleave = () => menu.hidden = true;
    card.append(img, heart, more, menu, go_, Object.assign(document.createElement('figcaption'), { textContent: g.name }));
    return card;
  }));
  if (!shown.length) fill('gList', [Object.assign(document.createElement('p'), { textContent: 'Aucun jeu. Ajoute-en un ou lance la détection.' })]);
}
async function play(g) {
  const apply = !g.epic && !!g.plan && await ask("Appliquer le profil d'alimentation du jeu, puis restaurer l'actuel à la fin ?");
  const cpu = []; let ram = 0, temp = 0;
  const timer = setInterval(async () => { const s = await invoke('stats'); cpu.push(s.cpu); ram = Math.max(ram, s.ram_used); try { temp = Math.max(temp, (await invoke('sensors')).temp || 0) } catch {} }, 2000);
  note('Session en cours…');
  try {
    const sec = await invoke('play', { exe: g.exe, apply });
    if (g.epic) return note('Jeu envoyé à Epic Games Launcher. Le suivi de session n’est pas disponible pour Epic.');
    const avg = cpu.length ? (cpu.reduce((a, b) => a + b) / cpu.length).toFixed(0) + ' %' : 'indisponible';
    const text = `${g.name} : ${Math.floor(sec / 60)} min ${sec % 60} s, processeur moyen ${avg}, mémoire maximale ${go(ram)} (PC entier), température GPU maximale ${temp ? temp.toFixed(0) + ' °C' : 'indisponible'}`;
    note(text); log(text);
  } finally { clearInterval(timer) }
}
$('search').oninput = library;
$('addGame').onclick = safe(async () => {
  const exe = await dlg.open({ filters: [{ name: 'Jeu', extensions: ['exe'] }] });
  if (!exe) return;
  const list = await invoke('games');
  list.push({ name: exe.split('\\').pop().replace(/\.exe$/i, ''), exe, plan: null });
  await invoke('save_games', { list }); library();
});
$('detect').onclick = safe(async () => {
  note('Détection…');
  const found = await invoke('detect'), list = (await invoke('games')).filter(g => g.appid !== '228980');
  const fresh = [];
  for (const f of found) {
    const old = list.find(g => g.name === f.name);
    if (old) Object.assign(old, { epic: f.epic, appid: f.appid, image: old.image || f.image }); else fresh.push(f);
  }
  if (fresh.length && await ask(`Ajouter ${fresh.length} jeux ?\n${fresh.slice(0, 15).map(g => g.name).join('\n')}`)) list.push(...fresh);
  await invoke('save_games', { list }); library();
  const epic = found.filter(g => g.epic || /\\Epic Games\\/i.test(g.exe)).length;
  note(`Détectés : ${found.length - epic} Steam, ${epic} Epic.` + (epic ? '' : ' Diagnostic Epic : ' + await invoke('epic_diag')));
});
$('folder').onclick = safe(async () => {
  const path = await dlg.open({ directory: true }); if (!path) return;
  note('Analyse…');
  fill('dList', (await invoke('folders', { path })).map(([p, n]) => row(`${(n / 1e9).toFixed(2)} Go  ${p}`))); note('Terminé. Rien n’a été supprimé.');
});
$('ping').onclick = safe(async () => {
  const [ms, lost] = await invoke('latency', { host: $('host').value.trim() });
  const text = `${$('host').value} : ${ms} ms, ${lost} échec(s)`; $('lList').prepend(row(text)); log('Latence ' + text);
});
const gauge = v => {
  const f = Math.min(Math.log10(1 + v) / 3, 1);
  $('arc').style.strokeDashoffset = 100 - f * 100; $('needle').style.transform = `rotate(${f * 270 - 135}deg)`; $('big').textContent = v.toFixed(1);
};
$('speed').onclick = async () => {
  if (!await ask('Contacter speed.cloudflare.com et transférer environ 33 Mo ?')) return;
  const url = 'https://speed.cloudflare.com/'; $('speed').disabled = true; ['mPing', 'mDown', 'mUp'].forEach(i => $(i).textContent = '—');
  try {
    $('phase').textContent = 'Ping'; await fetch(url + '__down?bytes=0'); let t = performance.now(); await fetch(url + '__down?bytes=0');
    const ping = (performance.now() - t).toFixed(0); $('mPing').textContent = ping + ' ms';
    $('phase').textContent = 'Réception'; let bytes = 0, down = 0;
    const res = await fetch(url + '__down?bytes=25000000'); if (!res.ok) throw res.status;
    const reader = res.body.getReader(); t = performance.now();
    for (let c; !(c = await reader.read()).done;) { bytes += c.value.length; down = bytes * 8 / 1000 / Math.max(performance.now() - t, 100); gauge(down) }
    $('mDown').textContent = down.toFixed(1); $('phase').textContent = 'Envoi'; gauge(0); t = performance.now();
    const r = await fetch(url + '__up', { method: 'POST', body: new Uint8Array(8000000) }); if (!r.ok) throw r.status;
    const up = 64000 / (performance.now() - t); gauge(up); $('mUp').textContent = up.toFixed(1); $('phase').textContent = 'Terminé';
    const text = `Réception ${down.toFixed(1)} Mbit/s, envoi ${up.toFixed(1)} Mbit/s, ping HTTP ${ping} ms`; $('lList').prepend(row(text)); log('Débit ' + text);
  } catch (e) { $('phase').textContent = 'Échec'; note('Test impossible : ' + e) }
  $('speed').disabled = false;
};
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? '', className: cls ?? '' });
$('build').onclick = safe(async () => {
  const s = await invoke('stats'), lines = (await invoke('journal')).split('\n').filter(Boolean).reverse();
  const card = (title, items) => { const a = el('article'), u = el('ul'); items.forEach(x => u.append(el('li', x))); a.append(el('small', title), u); return a };
  const ram = 100 * s.ram_used / s.ram_total, advice = [];
  s.disks.forEach(([n, f, t]) => { if (f / t < .15) advice.push(`${n} : moins de 15 % libres. Utilise Nettoyage ou Espace disque.`) });
  if (ram > 85) advice.push('Mémoire très sollicitée : ferme les applications inutiles.');
  $('repView').replaceChildren(el('h3', `Rapport du ${new Date().toLocaleString()}`),
    card('À RETENIR', advice.length ? advice : ['Aucune alerte sur le disque ni la mémoire au moment du relevé.']),
    card('ÉTAT', [`Processeur : ${s.cpu.toFixed(0)} %`, `Mémoire : ${go(s.ram_used)} sur ${go(s.ram_total)} (${ram.toFixed(0)} %)`, $('gpu').textContent]),
    card('DISQUES', s.disks.map(([n, f, t]) => `${n} : ${go(f)} libres sur ${go(t)}`)),
    card('PROCESSUS GOURMANDS', s.procs.map(([n, m]) => `${n} : ${mo(m)}`)),
    card('ACTIVITÉ RÉCENTE', lines.slice(0, 20)));
});
$('export').onclick = safe(async () => {
  if (!$('repView').children.length) return note('Prépare d’abord le rapport.');
  const html = `<!doctype html><meta charset="utf-8"><title>Rapport Axiome</title><style>body{font:14px Segoe UI,sans-serif;max-width:800px;margin:auto;padding:24px}article{border:1px solid #ccc;border-radius:12px;padding:14px;margin:12px 0}</style>${$('repView').innerHTML}`;
  note('Enregistré : ' + await invoke('report', { text: html }));
});
const color = c => document.documentElement.style.setProperty('--a', c);
try { const c = localStorage.getItem('color'); if (c) { $('color').value = c; color(c) } } catch {}
$('color').oninput = () => { color($('color').value); try { localStorage.setItem('color', $('color').value) } catch {} };
const load = { tasks: procs, power, boot, games: library };
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { note(''); safe(load[b.dataset.p] || (() => {}))() }));
(async function gpuTick() {
  const line = document.hidden ? null : await invoke('gpu');
  if (!document.hidden) { const p = line?.trim().split(', '); $('gpu').textContent = p ? `${p[0]} : ${p[1]}, ${p[2]} °C, ventilateur ${p[3]}` : 'Mesures GPU indisponibles (NVIDIA uniquement).' }
  setTimeout(gpuTick, 4000);
})();
