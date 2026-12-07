import Phaser from 'phaser';
import type { AssetEntry, AssetManifest } from '@/types/assets';

export const MANIFEST_CACHE_KEY = 'offline-asset-manifest';
export const MANIFEST_URL = 'assets/manifest.json';

export function queueManifestAssets(scene: Phaser.Scene, manifest: AssetManifest): void {
  for (const entry of manifest.assets) {
    if (entry.animated && entry.spritesheetPath) {
      scene.load.spritesheet(entry.id, entry.spritesheetPath, {
        frameWidth: entry.frameWidth,
        frameHeight: entry.frameHeight,
      });
    } else {
      scene.load.image(entry.id, entry.imagePath);
    }
  }
}

export function registerManifestAnimations(scene: Phaser.Scene, manifest: AssetManifest): void {
  for (const entry of manifest.assets) {
    if (!entry.animated || entry.frames <= 1) continue;
    const animKey = `${entry.id}:loop`;
    if (scene.anims.exists(animKey)) continue;

    scene.anims.create({
      key: animKey,
      frames: scene.anims.generateFrameNumbers(entry.id, {
        start: 0,
        end: entry.frames - 1,
      }),
      frameRate: entry.fps,
      repeat: -1,
    });
  }
}

export function getAssetEntry(manifest: AssetManifest, id: string): AssetEntry | undefined {
  return manifest.assets.find((asset) => asset.id === id);
}
