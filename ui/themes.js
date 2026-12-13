// Un thème remet son accent d'origine ; la couleur peut ensuite être changée à la main.
const accents = {'nuit': '#c6ff3d', 'axiome': '#6a5cff', 'ocean': '#22d3ee', 'braise': '#ff7a35', 'rose': '#ff6fb5', 'clair': '#4b3fe4'};
const theme = name => { document.documentElement.dataset.theme = name };
const chosen = accents[get('theme')] ? get('theme') : 'nuit';
$('theme').value = chosen; theme(chosen);
if (!get('color')) $('color').value = accents[chosen];
$('theme').onchange = () => {
  const name = $('theme').value; put('theme', name); theme(name);
  try { localStorage.removeItem('color') } catch {}
  document.documentElement.style.removeProperty('--a'); $('color').value = accents[name];
};
