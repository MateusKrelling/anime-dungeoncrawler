import Phaser from 'phaser';
import type { AssetManifest } from '@/types/assets';
import { eventBus } from '@/game/events/EventBus';
import { playerBuildStore } from '@/game/systems/PlayerBuildStore';
import { skillTreeOverlay } from '@/game/ui/SkillTreeOverlay';

interface TitleSceneData {
  manifest?: AssetManifest;
}

export class TitleScene extends Phaser.Scene {
  private manifest?: AssetManifest;
  private unsubBuild: (() => void) | null = null;

  constructor() {
    super({ key: 'TitleScene' });
  }

  init(data: TitleSceneData): void {
    this.manifest = data.manifest;
  }

  create(): void {
    const { width, height } = this.scale;
    skillTreeOverlay.ensureMounted();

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
      .text(width / 2, 86, 'AETHELGARD', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '54px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#0ea5e9',
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, 140, 'TORRE DAS CEM LÂMINAS  •  FASE 2: ÁRVORE DE HABILIDADES & COMBATE LETAL', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '14px',
        color: '#7dd3fc',
        letterSpacing: 2.5,
      })
      .setOrigin(0.5);

    // Exibe o protagonista validado no criador-assets-jogos
    if (this.textures.exists('hero-swordsman-idle')) {
      const hero = this.add.sprite(width / 2, height / 2 - 42, 'hero-swordsman-idle');
      hero.setScale(3.0);
      if (this.anims.exists('hero-swordsman-idle:loop')) {
        hero.play('hero-swordsman-idle:loop');
      }
    }

    // Botão principal holográfico para iniciar o Combate
    const btnY = height - 210;
    const btnWidth = 430;
    const btnHeight = 54;
    const btnContainer = this.add.container(width / 2, btnY);

    const btnBg = this.add
      .rectangle(0, 0, btnWidth, btnHeight, 0x0ea5e9, 0.22)
      .setStrokeStyle(2, 0x38bdf8, 0.95);
    const btnAccentLeft = this.add.rectangle(-btnWidth / 2 + 4, 0, 6, btnHeight - 8, 0x22d3ee, 1);
    const btnLabel = this.add
      .text(0, 0, 'INICIAR COMBATE — ARENA (ENTER)', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#f8fafc',
        letterSpacing: 1.5,
      })
      .setOrigin(0.5);

    btnContainer.add([btnBg, btnAccentLeft, btnLabel]);
    btnContainer.setSize(btnWidth, btnHeight);
    btnContainer.setInteractive({ useHandCursor: true });

    const startCombat = (): void => {
      if (skillTreeOverlay.isOpen()) return;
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

    // Botão secundário: ÁRVORE DE HABILIDADES [T]
    const treeBtnY = height - 142;
    const treeBtnWidth = 430;
    const treeBtnHeight = 46;
    const treeBtnContainer = this.add.container(width / 2, treeBtnY);

    const treeBtnBg = this.add
      .rectangle(0, 0, treeBtnWidth, treeBtnHeight, 0x1e293b, 0.72)
      .setStrokeStyle(2, 0xfacc15, 0.85);
    const treeAccentLeft = this.add.rectangle(-treeBtnWidth / 2 + 4, 0, 6, treeBtnHeight - 8, 0xfacc15, 1);

    const formatTreeLabel = (pts: number): string =>
      pts > 0 ? `ÁRVORE DE HABILIDADES [T]  •  +${pts} PTS` : 'ÁRVORE DE HABILIDADES [T]';

    const treeBtnLabel = this.add
      .text(0, 0, formatTreeLabel(playerBuildStore.getState().availablePoints), {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fef08a',
        letterSpacing: 1.4,
      })
      .setOrigin(0.5);

    treeBtnContainer.add([treeBtnBg, treeAccentLeft, treeBtnLabel]);
    treeBtnContainer.setSize(treeBtnWidth, treeBtnHeight);
    treeBtnContainer.setInteractive({ useHandCursor: true });

    const toggleSkillTree = (): void => {
      eventBus.emit('ui:toggle-skill-tree', {});
    };

    treeBtnContainer.on('pointerover', () => {
      treeBtnBg.setFillStyle(0xfacc15, 0.24);
      treeBtnBg.setStrokeStyle(2.5, 0xfef08a, 1);
      treeBtnContainer.setScale(1.02);
    });
    treeBtnContainer.on('pointerout', () => {
      treeBtnBg.setFillStyle(0x1e293b, 0.72);
      treeBtnBg.setStrokeStyle(2, 0xfacc15, 0.85);
      treeBtnContainer.setScale(1);
    });
    treeBtnContainer.on('pointerdown', toggleSkillTree);

    this.unsubBuild = eventBus.on('build:changed', ({ state }) => {
      treeBtnLabel.setText(formatTreeLabel(state.availablePoints));
    });

    const onEnterKey = (): void => {
      startCombat();
    };
    const onTKey = (): void => {
      if (!skillTreeOverlay.isOpen()) {
        toggleSkillTree();
      }
    };

    this.input.keyboard?.on('keydown-ENTER', onEnterKey);
    this.input.keyboard?.on('keydown-T', onTKey);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-ENTER', onEnterKey);
      this.input.keyboard?.off('keydown-T', onTKey);
      if (this.unsubBuild) {
        this.unsubBuild();
        this.unsubBuild = null;
      }
    });

    const loadedCount = this.manifest?.assets.length ?? 0;
    this.add
      .text(
        width / 2,
        height - 62,
        `Assets offline: ${loadedCount}  |  Controles: WASD • Click/J • K • Q/E/R/F • Space • RightClick/L • T (Árvore)`,
        {
          fontFamily: 'monospace',
          fontSize: '13px',
          color: '#34d399',
        }
      )
      .setOrigin(0.5);
  }
}
