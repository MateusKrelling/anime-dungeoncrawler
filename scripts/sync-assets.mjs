#!/usr/bin/env node
/**
 * Sincroniza todos os assets do projeto `anime-dungeoncrawler` já validados
 * em https://mateuskrelling.github.io/criador-assets-jogos/build-report.json
 * e catalog.json para public/assets/ (execução 100% offline).
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = 'https://mateuskrelling.github.io/criador-assets-jogos';
const PROJECT_PREFIX = 'assets-src/anime-dungeoncrawler/';
const PUBLIC_ASSETS_DIR = path.resolve(process.cwd(), 'public/assets');

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ao buscar ${url}`);
  return res.json();
}

async function downloadFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ao baixar ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) throw new Error(`Arquivo vazio: ${url}`);
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  await fs.writeFile(destPath, buf);
  return buf.length;
}

async function main() {
  const [report, catalog] = await Promise.all([
    fetchJson(`${BASE_URL}/build-report.json`),
    fetchJson(`${BASE_URL}/catalog.json`),
  ]);

  const validatedById = new Map();
  for (const r of report.results ?? []) {
    if (
      typeof r.file === 'string' &&
      r.file.startsWith(PROJECT_PREFIX) &&
      (r.status === 'rendered' || r.status === 'cached' || r.status === 'success') &&
      r.id
    ) {
      validatedById.set(r.id, r);
    }
  }

  if (validatedById.size === 0) {
    console.log(
      `Nenhum asset de '${PROJECT_PREFIX}' apareceu ainda em build-report.json (último build: ${report.finishedAt}).`
    );
    return;
  }

  const manifestEntries = [];
  for (const item of catalog.assets ?? []) {
    const id = item?.meta?.id;
    const reportEntry = validatedById.get(id);
    if (!reportEntry) continue;

    const subcat = item.subfolder || item.meta.category || 'geral';
    const relDir = `assets/${subcat}/${id}`;
    const absDir = path.join(PUBLIC_ASSETS_DIR, subcat, id);
    const files = item.files ?? {};

    let imagePath = `${relDir}/${id}.png`;
    let modelPath;
    let spritesheetPath;
    let spritesheetMetaPath;

    for (const [filename, remotePath] of Object.entries(files)) {
      if (filename.endsWith('.zip') || filename.endsWith('.gif') || filename.endsWith('.obj')) continue;
      const dest = path.join(absDir, filename);
      await downloadFile(`${BASE_URL}/${remotePath}`, dest);

      if (filename === `${id}.png` || filename === `${id}.svg` || (item.meta.type === '3d' && filename === 'thumbnail.png')) {
        imagePath = `${relDir}/${filename}`;
      } else if (filename === `${id}.glb`) {
        modelPath = `${relDir}/${filename}`;
      } else if (filename === `${id}.spritesheet.png`) {
        spritesheetPath = `${relDir}/${filename}`;
      } else if (filename === `${id}.spritesheet.json`) {
        spritesheetMetaPath = `${relDir}/${filename}`;
      }
    }

    manifestEntries.push({
      id,
      name: item.meta.name ?? id,
      subcategory: subcat,
      type: item.meta.type === 'svg' ? 'svg' : item.meta.type === '3d' ? '3d' : '2d',
      animated: Boolean(item.meta.animated),
      frameWidth: item.meta.width ?? 64,
      frameHeight: item.meta.height ?? 64,
      frames: item.meta.animated ? (item.meta.frames ?? 1) : 1,
      fps: item.meta.animated ? (item.meta.fps ?? 10) : 0,
      imagePath,
      ...(modelPath ? { modelPath } : {}),
      ...(spritesheetPath ? { spritesheetPath } : {}),
      ...(spritesheetMetaPath ? { spritesheetMetaPath } : {}),
      sourceRepoPath: reportEntry.file,
      validatedHash: reportEntry.hash ?? '',
    });
  }

  const manifest = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    assets: manifestEntries,
  };

  await fs.mkdir(PUBLIC_ASSETS_DIR, { recursive: true });
  await fs.writeFile(
    path.join(PUBLIC_ASSETS_DIR, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );

  console.log(`Sincronizados ${manifestEntries.length} assets validados para public/assets/manifest.json.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
