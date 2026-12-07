import Phaser from 'phaser';
import type { AssetManifest } from '@/types/assets';

interface TitleSceneData {
  manifest?: AssetManifest;
}

export class TitleScene extends Phaser.Scene {
  private manifest?: AssetManifest;

  constructor() {
    super({ key: 'TitleScene' });
  }

  init(data: TitleSceneData): void {
    this.manifest = data.manifest;
  }

  create(): void {
    const { width, height } = this.scale;

    // Fundo estilizado holográfico VRMMO (gradiente espacial escuro via Graphics apenas para o backdrop)
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x070b14, 0x070b14, 0x0f172a, 0x16213e, 1);
    bg.fillRect(0, 0, width, height);

    // Grid sutil estilo interface Aincrad
    bg.lineStyle(1, 0x38bdf8, 0.08);
    for (let x = 0; x <= width; x += 48) {
      bg.lineBetween(x, 0, x, height);
    }
    for (let y = 0; y <= height; y += 48) {
      bg.lineBetween(0, y, width, y);
    }

    this.add
      .text(width / 2, 92, 'AETHELGARD', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '54px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#0ea5e9',
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, 146, 'TORRE DAS CEM LÂMINAS  •  FASE 1: COMBATE LETAL', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '15px',
        color: '#7dd3fc',
        letterSpacing: 3,
      })
      .setOrigin(0.5);

    // Exibe o protagonista validado no criador-assets-jogos
    if (this.textures.exists('hero-swordsman-idle')) {
      const hero = this.add.sprite(width / 2, height / 2 - 20, 'hero-swordsman-idle');
      hero.setScale(3.2);
      if (this.anims.exists('hero-swordsman-idle:loop')) {
        hero.play('hero-swordsman-idle:loop');
      }
    }

    // Botão holográfico interativo estilo VRMMO para iniciar o Combate da Fase 1
    const btnY = height - 175;
    const btnWidth = 430;
    const btnHeight = 58;
    const btnContainer = this.add.container(width / 2, btnY);

    const btnBg = this.add
      .rectangle(0, 0, btnWidth, btnHeight, 0x0ea5e9, 0.22)
      .setStrokeStyle(2, 0x38bdf8, 0.95);
    const btnAccentLeft = this.add.rectangle(-btnWidth / 2 + 4, 0, 6, btnHeight - 8, 0x22d3ee, 1);
    const btnLabel = this.add
      .text(0, 0, 'INICIAR COMBATE — FASE 1 (ENTER)', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#f8fafc',
        letterSpacing: 1.5,
      })
      .setOrigin(0.5);

    btnContainer.add([btnBg, btnAccentLeft, btnLabel]);
    btnContainer.setSize(btnWidth, btnHeight);
    btnContainer.setInteractive({ useHandCursor: true });

    const startCombat = (): void => {
      this.scene.start('CombatScene');
    };

    btnContainer.on('pointerover', () => {
      btnBg.setFillStyle(0x38bdf8, 0.38);
      btnBg.setStrokeStyle(2.5, 0x7dd3fc, 1);
      btnContainer.setScale(1.03);
    });
    btnContainer.on('pointerout', () => {
      btnBg.setFillStyle(0x0ea5e9, 0.22);
      btnBg.setStrokeStyle(2, 0x38bdf8, 0.95);
      btnContainer.setScale(1);
    });
    btnContainer.on('pointerdown', startCombat);

    this.input.keyboard?.once('keydown-ENTER', startCombat);

    const loadedCount = this.manifest?.assets.length ?? 0;
    this.add
      .text(
        width / 2,
        height - 76,
        `Assets offline carregados do manifesto: ${loadedCount}  |  Controles: WASD • Click/J • K • Q/E • Space • RightClick/L`,
        {
          fontFamily: 'monospace',
          fontSize: '13px',
          color: '#34d399',
        }
      )
      .setOrigin(0.5);
  }
}
