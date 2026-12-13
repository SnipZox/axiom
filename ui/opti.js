// Effets sonores synthétisés (aucun fichier audio).
let audio;
function tone(freqs, type = 'sine', length = .09) {
  if (get('sound') === 'off') return;
  audio ??= new AudioContext();
  const volume = Number(get('volume') ?? 40) / 400;
  freqs.forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .07;
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.25, t + length);
    g.gain.setValueAtTime(volume + .0001, t); g.gain.exponentialRampToValueAtTime(.0001, t + length);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + length);
  });
}
const sfx = { click: () => tone([520], 'triangle', .05), nav: () => tone([330, 495]), ok: () => tone([523, 659, 784, 1047], 'triangle', .18), bad: () => tone([180, 130], 'sawtooth', .16), info: () => tone([660, 880]) };
document.addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.closest('nav') ? sfx.nav() : sfx.click() }, true);
new MutationObserver(() => { const t = $('msg').textContent; if (t) /^(Erreur|Test impossible)/.test(t) ? sfx.bad() : sfx.info() }).observe($('msg'), { childList: true });
$('msg').onclick = () => note('');
$('sound').checked = get('sound') !== 'off'; $('volume').value = get('volume') ?? 40;
$('sound').onchange = () => { put('sound', $('sound').checked ? 'on' : 'off'); sfx.ok() };
$('volume').onchange = () => { put('volume', $('volume').value); sfx.ok() };

// Mode Optimisation : aperçu, confirmation, puis retour au profil précédent.
const fast = plans => plans.find(p => ['e9a42b02-d5df-448d-aa00-03f14749eb61', '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'].includes(p[0])) ?? plans.find(p => /perf/i.test(p[1]));
const state = () => { const on = get('before') !== null; $('optiState').textContent = on ? 'ACTIVÉ' : 'DÉSACTIVÉ'; $('optiOff').disabled = !on; $('optiOn').disabled = on };
async function preview() {
  const best = fast(await invoke('plans'));
  $('optiPlan').textContent = best ? `Activer le profil « ${best[1]} » (réversible)` : 'Aucun profil performant sur ce PC : alimentation inchangée';
  fill('optiApps', (await invoke('processes')).filter(p => !/axiom/i.test(p[1])).slice(0, 8).map(([pid, name, m]) => {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox' }); box.dataset.pid = pid; box.dataset.name = name;
    return row(`${name}  ${mo(m)}`, box);
  }));
}
$('optiOn').onclick = safe(async () => {
  const plans = await invoke('plans'), best = fast(plans), current = plans.find(p => p[2]);
  const apps = [...document.querySelectorAll('#optiApps input:checked')], temp = $('optiTemp').checked;
  if (!await ask(`Activer le mode Optimisation ?\n${best ? 'Alimentation : ' + best[1] : 'Alimentation inchangée'}\nApplications à fermer : ${apps.map(a => a.dataset.name).join(', ') || 'aucune'}\n${temp ? 'Les fichiers temporaires seront supprimés définitivement.' : ''}`)) return;
  const before = (await invoke('stats')).ram_used, done = [];
  if (best && current) { await invoke('set_plan', { id: best[0] }); done.push('alimentation réglée sur ' + best[1]) }
  put('before', current?.[0] ?? '');
  let closed = 0; for (const a of apps) try { await invoke('close', { pid: Number(a.dataset.pid), name: a.dataset.name }); closed++ } catch {}
  if (apps.length) done.push(`${closed} demande(s) de fermeture sur ${apps.length}`);
  if (temp) { await invoke('scan', { windows: false }); const [n, freed] = await invoke('clean'); done.push(`${n} fichiers supprimés (${mo(freed)})`) }
  await new Promise(r => setTimeout(r, 3000));
  const after = (await invoke('stats')).ram_used;
  $('optiResult').textContent = `${done.join(', ') || 'Aucun changement'}. Mémoire utilisée : ${go(before)} avant, ${go(after)} après.`;
  log('Optimisation : ' + $('optiResult').textContent); state(); sfx.ok(); preview();
});
$('optiOff').onclick = safe(async () => {
  const id = get('before'); if (id) await invoke('set_plan', { id });
  try { localStorage.removeItem('before') } catch {}
  $('optiResult').textContent = 'Profil d’alimentation précédent restauré. Les applications fermées ne sont pas relancées.'; state(); sfx.info();
});
state();
document.querySelector('nav [data-p="boost"]').addEventListener('click', safe(preview));
document.querySelector('nav [data-p="pc"]').addEventListener('click', safe(async () => {
  const p = await invoke('pc_info'), g = await invoke('gpu');
  fill('pcList', [`Nom : ${p.name}`, `Système : ${p.os}`, `Processeur : ${p.cpu} (${p.threads} threads)`, `Mémoire : ${go(p.ram)}`,
    `Carte graphique : ${g ? g.split(',')[0] : 'voir Accueil, carte des capteurs'}`, `Allumé depuis : ${Math.floor(p.uptime / 3600)} h ${Math.floor(p.uptime % 3600 / 60)} min`].map(t => row(t)));
}));
