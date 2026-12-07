import Phaser from 'phaser';
import { BootScene } from '@/game/scenes/BootScene';
import { TitleScene } from '@/game/scenes/TitleScene';
import { CombatScene } from '@/game/scenes/CombatScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: 1280,
  height: 720,
  backgroundColor: '#070b14',
  pixelArt: false,
  antialias: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [BootScene, TitleScene, CombatScene],
};

new Phaser.Game(config);
