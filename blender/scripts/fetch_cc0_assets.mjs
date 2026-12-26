// Downloads CC0 (Poly Haven) and OFL (Google Fonts) references used by the Shree Mansion exterior build.
// Sources + licences are recorded in blender/assets/CREDITS_SHREE_MANSION.md.
// Run: node blender/scripts/fetch_cc0_assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const texDir = path.join(here, '..', 'assets', 'textures');
const hdriDir = path.join(here, '..', 'assets', 'hdri');
const fontDir = path.join(here, '..', 'assets', 'fonts');
for (const d of [texDir, hdriDir, fontDir]) fs.mkdirSync(d, { recursive: true });

const UA = { 'User-Agent': 'clubt3-site-build/1.0' };

async function getBuf(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

const textures = ['asphalt_04', 'rectangular_paving', 'concrete_pavers_02', 'painted_metal_shutter', 'plaster_grey_04', 'concrete_wall_008'];
const maps = ['Diffuse', 'nor_gl', 'Rough'];
for (const id of textures) {
  const meta = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA })).json();
  for (const map of maps) {
    const entry = meta[map]?.['1k']?.jpg;
    if (!entry?.url) {
      console.log('skip', id, map);
      continue;
    }
    const file = path.join(texDir, `ph_${id}_${map.toLowerCase()}${map === 'Diffuse' ? '' : '_' + map.toLowerCase()}.jpg`);
    if (fs.existsSync(file) && fs.statSync(file).size === entry.size) continue;
    fs.writeFileSync(file, await getBuf(entry.url));
    console.log('saved', path.basename(file), entry.size);
  }
}

const hdriMeta = await (await fetch('https://api.polyhaven.com/files/satara_night', { headers: UA })).json();
const hdri = hdriMeta.hdri['2k'].hdr;
const hdriFile = path.join(hdriDir, 'satara_night_2k.hdr');
if (!fs.existsSync(hdriFile)) {
  fs.writeFileSync(hdriFile, await getBuf(hdri.url));
  console.log('saved', path.basename(hdriFile), hdri.size);
}

const fonts = [
  ['PlayfairDisplay.ttf', 'https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf'],
  ['PlayfairDisplay-OFL.txt', 'https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/OFL.txt'],
  ['GreatVibes-Regular.ttf', 'https://raw.githubusercontent.com/google/fonts/main/ofl/greatvibes/GreatVibes-Regular.ttf'],
  ['GreatVibes-OFL.txt', 'https://raw.githubusercontent.com/google/fonts/main/ofl/greatvibes/OFL.txt'],
];
for (const [name, url] of fonts) {
  const file = path.join(fontDir, name);
  if (fs.existsSync(file)) continue;
  try {
    fs.writeFileSync(file, await getBuf(url));
    console.log('saved', name);
  } catch (e) {
    console.log('font failed', name, String(e.message).slice(0, 100));
  }
}
