import Phaser from 'phaser';
import type { AssetManifest } from '@/types/assets';
import {
  MANIFEST_CACHE_KEY,
  MANIFEST_URL,
  queueManifestAssets,
  registerManifestAnimations,
} from '@/game/AssetLoader';
import { eventBus } from '@/game/events/EventBus';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    this.load.json(MANIFEST_CACHE_KEY, MANIFEST_URL);
  }

  create(): void {
    const manifest = this.cache.json.get(MANIFEST_CACHE_KEY) as AssetManifest | undefined;
    if (!manifest || !Array.isArray(manifest.assets)) {
      this.add
        .text(this.scale.width / 2, this.scale.height / 2, 'ERRO: assets/manifest.json inválido', {
          color: '#f87171',
          fontSize: '18px',
        })
        .setOrigin(0.5);
      return;
    }

    if (manifest.assets.length === 0) {
      this.scene.start('TitleScene', { manifest });
      return;
    }

    queueManifestAssets(this, manifest);
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      registerManifestAnimations(this, manifest);
      eventBus.emit('assets:loaded', { count: manifest.assets.length });
      this.scene.start('TitleScene', { manifest });
    });
    this.load.start();
  }
}
