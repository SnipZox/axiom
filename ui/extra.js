// Graphique, capteurs, affichage des cartes, administrateur et langue.
// Graphique défilant : interpolé à chaque image entre deux mesures.
const samples = []; let last = performance.now();
setInterval(() => {
  if (document.hidden) return;
  samples.push($('cpuBar').value); if (samples.length > 62) samples.shift(); last = performance.now();
  $('chartInfo').textContent = `Processeur sur 1 min : moyenne ${(samples.reduce((a, b) => a + b) / samples.length).toFixed(0)} %, maximum ${Math.max(...samples).toFixed(0)} %`;
}, 1000);
(function draw(now) {
  requestAnimationFrame(draw);
  const c = $('chart'), w = c.clientWidth; if (!w || samples.length < 2) return;
  if (c.width !== Math.round(w * devicePixelRatio)) { c.width = Math.round(w * devicePixelRatio); c.height = 120 * devicePixelRatio }
  const g = c.getContext('2d'), step = w / 60, t = $('anim').checked ? Math.min((now - last) / 1000, 1) : 1;
  g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); g.clearRect(0, 0, w, 120); g.beginPath();
  const pts = samples.map((v, i) => [w - (samples.length - 2 - i + t) * step, 112 - v * 1.04]);
  g.moveTo(...pts[0]);
  for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [x, y] = pts[i], m = (a + x) / 2; g.bezierCurveTo(m, b, m, y, x, y) }
  g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--a'); g.lineWidth = 2.5; g.stroke();
})(0);
(async function sensorTick() {
  if (!document.hidden) try {
    const s = await invoke('sensors');
    fill('sensors', s.lines.map(t => row(t)));
    if (!s.lines.length) fill('sensors', [row('Aucun capteur accessible sur ce PC.')]);
  } catch (e) { fill('sensors', [row('Capteurs indisponibles : ' + e)]) }
  setTimeout(sensorTick, 6000);
})();
$('driver').onclick = safe(async () => {
  if (!await ask('Installer PawnIO, un pilote noyau tiers, avec winget ? Il sert aux capteurs du processeur et du boîtier.')) return;
  await invoke('driver'); log('Installation de PawnIO demandée'); note('Après l’installation, relance Axiome en administrateur.');
});
$('admin').onclick = safe(async () => { if (await ask('Relancer Axiome en administrateur ?')) await invoke('elevate') });
document.querySelectorAll('.stop').forEach(b => b.onclick = () => invoke('cancel'));
document.querySelectorAll('#home article').forEach(a => {
  const name = a.querySelector('small').textContent, key = 'hide:' + name;
  const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
  try { box.checked = !localStorage.getItem(key) } catch {}
  a.hidden = !box.checked;
  box.onchange = () => { a.hidden = !box.checked; try { box.checked ? localStorage.removeItem(key) : localStorage.setItem(key, 1) } catch {} };
  const label = document.createElement('label'); label.append(box, ' ' + name + ' '); $('cards').append(label);
});
// Libellés fixes en anglais. Les mesures et messages restent en français.
const en = { 'ENTRETENIR': 'MAINTAIN', 'JOUER': 'PLAY', 'ANALYSER': 'ANALYZE', 'En direct': 'Live', 'Détails du PC': 'PC details', 'Que veux-tu faire ?': 'What do you want to do?', 'Accueil': 'Home', 'Jeux': 'Games', 'Démarrage': 'Startup', 'Processus': 'Processes', 'Alimentation': 'Power', 'Espace disque': 'Disk space', 'Connexion': 'Connection', 'Rapport': 'Report', 'Nettoyage': 'Cleanup', 'Paramètres': 'Settings',
  'JEUX': 'GAMES', 'DÉMARRAGE': 'STARTUP', 'PROCESSUS': 'PROCESSES', 'ALIMENTATION': 'POWER', 'ESPACE DISQUE': 'DISK SPACE', 'CONNEXION': 'CONNECTION', 'RAPPORT': 'REPORT', 'NETTOYAGE': 'CLEANUP', 'PARAMÈTRES': 'SETTINGS',
  'Ajouter': 'Add', 'Détecter Steam et Epic': 'Detect Steam and Epic', 'Choisir un dossier': 'Choose a folder', 'Tester la vitesse': 'Speed test', 'Mesurer': 'Measure', 'Préparer': 'Prepare', 'Enregistrer dans Documents': 'Save to Documents', 'Analyser': 'Scan', 'Supprimer': 'Delete', 'Arrêter': 'Stop', 'Rechercher une mise à jour': 'Check for updates', 'Installer le pilote de capteurs': 'Install sensor driver', 'Relancer en administrateur': 'Restart as administrator', 'Ton PC en direct.': 'Your PC, live.' };
let lang = 'fr'; try { lang = localStorage.getItem('lang') || 'fr' } catch {}
$('lang').value = lang;
$('lang').onchange = () => { try { localStorage.setItem('lang', $('lang').value) } catch {} location.reload() };
if (lang === 'en') document.querySelectorAll('nav button, nav small, h2, h3, button:not(.act), main p').forEach(e => { const t = en[e.textContent]; if (t) e.textContent = t });

// Raccourcis de l'accueil et recherche dans le menu.
const tabs = [...document.querySelectorAll('nav button')];
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => tabs.find(t => t.dataset.p === b.dataset.go).click());
const words = { home: 'accueil', clean: 'nettoyage temporaires place', disk: 'espace disque dossiers', boot: 'démarrage windows', tasks: 'processus applications fermer', games: 'jeux steam epic', power: 'alimentation performances', net: 'connexion débit latence ping internet', rep: 'rapport export', settings: 'paramètres langue couleur mise à jour capteurs' };
const plain = t => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const matches = () => tabs.filter(t => plain(words[t.dataset.p] + ' ' + t.textContent).includes(plain($('find').value)));
$('find').oninput = () => { const ok = matches(); tabs.forEach(t => t.hidden = !ok.includes(t)) };
$('find').onkeydown = e => { if (e.key === 'Enter' && matches()[0]) { matches()[0].click(); $('find').value = ''; $('find').oninput() } };
addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); $('find').focus() } });
