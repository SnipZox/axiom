const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const go = n => (n / 1073741824).toFixed(1) + ' Go';
const list = (id, rows) => $(id).replaceChildren(...rows.map(t => Object.assign(document.createElement('li'), { textContent: t })));

document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  const swap = () => {
    document.querySelectorAll('nav button, section').forEach(e => e.classList.remove('on'));
    b.classList.add('on'); $(b.dataset.p).classList.add('on'); document.querySelector('main').scrollTop = 0;
  };
  if (document.startViewTransition && !document.body.classList.contains('still')) document.startViewTransition(swap); else swap();
});
const still = () => { document.body.classList.toggle('still', !$('anim').checked); try { localStorage.setItem('anim', $('anim').checked) } catch {} };
try { $('anim').checked = localStorage.getItem('anim') !== 'false' } catch {}
$('anim').onchange = still; still();

async function tick() {
  if (!document.hidden) try {
    const s = await invoke('stats'), ram = 100 * s.ram_used / s.ram_total;
    $('cpu').textContent = s.cpu.toFixed(0) + ' %'; $('cpuBar').value = s.cpu;
    $('ram').textContent = go(s.ram_used) + ' / ' + go(s.ram_total); $('ramBar').value = ram;
    list('disks', s.disks.map(([n, free, total]) => `${n}  ${go(free)} libres sur ${go(total)}`));
    list('procs', s.procs.map(([n, m]) => `${n}  ${(m / 1048576).toFixed(0)} Mo`));
  } catch (e) { $('cpu').textContent = 'indisponible' }
  setTimeout(tick, 1000);
}
tick();

let count = 0;
$('scan').onclick = async () => {
  $('scan').disabled = true; $('del').disabled = true; $('info').textContent = 'Analyse en cours…';
  try {
    const f = await invoke('scan', { windows: $('winTemp').checked }); count = f.length;
    $('info').textContent = `${count} fichiers, ${(f.reduce((t, x) => t + x[1], 0) / 1048576).toFixed(1)} Mo. ${count > 500 ? 'Les 500 premiers sont listés.' : ''}`;
    list('files', f.slice(0, 500).map(x => x[0])); $('del').disabled = !count;
  } catch (e) { $('info').textContent = 'Erreur : ' + e }
  $('scan').disabled = false;
};
// Confirmation en deux clics, intégrée à la page.
$('del').onclick = async () => {
  const b = $('del');
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = `Confirmer : supprimer définitivement ${count} fichiers`; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Supprimer' }, 5000); return }
  b.disabled = true; delete b.dataset.sure; b.textContent = 'Supprimer';
  try { const [n, freed, err] = await invoke('clean'); log(`Nettoyage : ${n} fichiers, ${err} erreurs`); $('info').textContent = `${n} fichiers supprimés, ${(freed / 1048576).toFixed(1)} Mo libérés, ${err} ignorés ou en erreur.`; list('files', []) }
  catch (e) { $('info').textContent = 'Erreur : ' + e }
};

// Mise à jour intégrée ; le téléchargement manuel reste en secours.
let update;
async function checkUpdate(manual) {
  try {
    update = await window.__TAURI__.updater.check();
    if (!update) { if (manual) $('upd').textContent = 'Tu as la dernière version.'; return }
    $('ovTitle').textContent = 'Axiome ' + update.version;
    $('ovNotes').textContent = `Tu as la ${update.currentVersion}. ${update.body || ''}`;
    $('overlay').hidden = false;
  } catch (e) { if (manual) $('upd').textContent = 'Vérification impossible : ' + e }
}
$('check').onclick = () => checkUpdate(true);
$('later').onclick = () => $('overlay').hidden = true;
$('manual').onclick = () => invoke('open_url', { url: 'https://github.com/SnipZox/axiom/releases/latest' });
$('install').onclick = async () => {
  $('install').disabled = $('later').disabled = true;
  let total = 0, got = 0;
  try {
    await update.download(e => {
      if (e.event === 'Started') total = e.data.contentLength || 0;
      if (e.event === 'Progress') { got += e.data.chunkLength; if (total) $('ovBar').value = 100 * got / total; $('ovState').textContent = `Téléchargement… ${(got / 1048576).toFixed(1)} Mo` }
    });
    $('ovState').textContent = 'Installation… Axiome va se fermer puis redémarrer.';
    await invoke('stop_sensors', { stop: true });
    await update.install();
    await window.__TAURI__.process.relaunch();
  } catch (e) {
    await invoke('stop_sensors', { stop: false });
    $('ovState').textContent = 'Échec : ' + e; $('manual').hidden = false; $('install').disabled = $('later').disabled = false;
  }
};
window.__TAURI__.app.getVersion().then(v => $('version').textContent = v);
checkUpdate(false);
