// D-042: pulls small CC0 PBR detail maps (ambientCG, https://ambientcg.com/, CC0 1.0) and bakes them
// down to compact 512px WebP maps under public/textures/pbr/ for the in-app material enhancer.
// Source: ambientCG 1K-JPG zips (unmodified maps, only resized + re-encoded).
// Run: node scripts/fetch_pbr_textures.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'public', 'textures', 'pbr');
const tmpDir = path.join(os.tmpdir(), 'clubt3-ambientcg');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

const UA = { 'User-Agent': 'clubt3-site-build/1.0' };

// key -> { id, maps }  (ambientCG map suffixes)
const ASSETS = [
  { key: 'wall', id: 'PaintedPlaster017', maps: ['NormalGL', 'Roughness'] },
  { key: 'steel', id: 'Metal009', maps: ['Roughness'] },
  { key: 'powder', id: 'Metal027', maps: ['NormalGL', 'Roughness'] },
  { key: 'rubber', id: 'Rubber004', maps: ['NormalGL', 'Roughness'] },
  { key: 'vinyl', id: 'Leather026', maps: ['NormalGL', 'Roughness'] },
  { key: 'terrazzo', id: 'Terrazzo005', maps: ['NormalGL', 'Roughness'] },
  { key: 'wood', id: 'WoodFloor064', maps: ['Roughness'] },
  { key: 'plastic', id: 'Plastic010', maps: ['NormalGL', 'Roughness'] },
];

const SUFFIX = { Color: 'color', NormalGL: 'normal', Roughness: 'rough' };
const QUALITY = { Color: 82, NormalGL: 88, Roughness: 82 };

async function download(id) {
  const zip = path.join(tmpDir, `${id}_1K-JPG.zip`);
  if (fs.existsSync(zip) && fs.statSync(zip).size > 100_000) return zip;
  const url = `https://ambientcg.com/get?file=${id}_1K-JPG.zip`;
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(zip, buf);
  console.log('downloaded', id, `${Math.round(buf.length / 1024)} KB`);
  return zip;
}

function extract(zip, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const res = spawnSync('tar', ['-xf', zip, '-C', dir], { stdio: 'pipe' });
  if (res.status !== 0) throw new Error(`tar failed for ${zip}: ${res.stderr.toString().slice(0, 200)}`);
}

const stats = {};
for (const asset of ASSETS) {
  const zip = await download(asset.id);
  const dir = path.join(tmpDir, asset.id);
  if (!fs.existsSync(dir) || fs.readdirSync(dir).length === 0) extract(zip, dir);
  const files = fs.readdirSync(dir);
  stats[asset.key] = { id: asset.id, maps: {} };
  for (const map of asset.maps) {
    const name = files.find((f) => f.includes(`_1K-JPG_${map}.`));
    if (!name) throw new Error(`missing ${asset.id} ${map} in ${files.join(', ')}`);
    const src = path.join(dir, name);
    const outName = `${asset.key}_${SUFFIX[map]}.webp`;
    const outPath = path.join(outDir, outName);
    let img = sharp(src).resize(512, 512, { fit: 'fill' });
    if (map === 'Roughness') img = img.grayscale();
    await img.webp({ quality: QUALITY[map], effort: 6 }).toFile(outPath);
    const meta = await sharp(outPath).metadata();
    const st = await sharp(outPath).stats();
    stats[asset.key].maps[map] = {
      file: outName,
      kb: +(fs.statSync(outPath).size / 1024).toFixed(1),
      size: `${meta.width}x${meta.height}`,
      mean: st.channels.map((c) => +c.mean.toFixed(1)),
      std: st.channels.map((c) => +c.stdev.toFixed(1)),
    };
    console.log(`baked ${outName} ${stats[asset.key].maps[map].kb} KB mean=${st.channels.map((c) => c.mean.toFixed(0)).join(',')}`);
  }
}

const totalKb = fs.readdirSync(outDir).filter((f) => f.endsWith('.webp')).reduce((s, f) => s + fs.statSync(path.join(outDir, f)).size / 1024, 0);
console.log('total webp KB', Math.round(totalKb));

const credits = `# AmbientCG CC0 PBR detail maps (D-042)

Source: [ambientCG](https://ambientcg.com/) - all assets are licensed **CC0 1.0 Universal (Public Domain)**.
Downloaded via the official 1K-JPG zips (\`https://ambientcg.com/get?file=<id>_1K-JPG.zip\`), resized to 512x512
and re-encoded as WebP by \`scripts/fetch_pbr_textures.mjs\`. No edits to the texture content itself.

| Local key | ambientCG asset | Maps baked | Asset page |
| --- | --- | --- | --- |
${ASSETS.map((a) => `| \`${a.key}\` | ${a.id} | ${a.maps.map((m) => SUFFIX[m]).join(', ')} | https://ambientcg.com/a/${a.id} |`).join('\n')}

Served read-only from \`/textures/pbr/\` and applied by \`components/journey/pbrMaterials.ts\`.
`;
fs.writeFileSync(path.join(outDir, 'CREDITS.md'), credits);
fs.writeFileSync(path.join(tmpDir, 'stats.json'), JSON.stringify(stats, null, 1));
