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
      .text(width / 2, 140, 'TORRE DAS CEM LÂMINAS  •  ANDAR 1: PRADARIA DE PEDRA & CATACUMBAS DE VALBANNA', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '14px',
        color: '#7dd3fc',
        letterSpacing: 2.2,
      })
      .setOrigin(0.5);

    // Exibe o protagonista validado no criador-assets-jogos
    if (this.textures.exists('hero-swordsman-idle')) {
      const hero = this.add.sprite(width / 2, height / 2 - 58, 'hero-swordsman-idle');
      hero.setScale(2.8);
      if (this.anims.exists('hero-swordsman-idle:loop')) {
        hero.play('hero-swordsman-idle:loop');
      }
    }

    const startDungeon = (): void => {
      if (skillTreeOverlay.isOpen()) return;
      this.scene.start('DungeonScene');
    };
    const startBoss = (): void => {
      if (skillTreeOverlay.isOpen()) return;
      this.scene.start('BossScene');
    };
    const startArena = (): void => {
      if (skillTreeOverlay.isOpen()) return;
      this.scene.start('CombatScene');
    };
    const toggleSkillTree = (): void => {
      eventBus.emit('ui:toggle-skill-tree', {});
    };

    const makeButton = (
      x: number,
      y: number,
      w: number,
      h: number,
      label: string,
      opts: { fill: number; fillAlpha: number; stroke: number; accent: number; textColor: string; fontSize?: string },
      onClick: () => void
    ): Phaser.GameObjects.Text => {
      const container = this.add.container(x, y);
      const rect = this.add.rectangle(0, 0, w, h, opts.fill, opts.fillAlpha).setStrokeStyle(2, opts.stroke, 0.92);
      const accent = this.add.rectangle(-w / 2 + 4, 0, 6, h - 8, opts.accent, 1);
      const text = this.add
        .text(0, 0, label, {
          fontFamily: 'Segoe UI, system-ui, sans-serif',
          fontSize: opts.fontSize ?? '15px',
          fontStyle: 'bold',
          color: opts.textColor,
          letterSpacing: 1.3,
        })
        .setOrigin(0.5);
      container.add([rect, accent, text]);
      container.setSize(w, h);
      container.setInteractive({ useHandCursor: true });
      container.on('pointerover', () => {
        rect.setFillStyle(opts.stroke, 0.34);
        container.setScale(1.02);
      });
      container.on('pointerout', () => {
        rect.setFillStyle(opts.fill, opts.fillAlpha);
        container.setScale(1);
      });
      container.on('pointerdown', onClick);
      return text;
    };

    // Botão principal: Andar 1 Completo (Vila de Valbanna + Catacumbas + Chefe)
    makeButton(
      width / 2,
      height - 234,
      480,
      54,
      'EXPLORAR ANDAR 1 — VALBANNA (ENTER)',
      { fill: 0x0ea5e9, fillAlpha: 0.24, stroke: 0x38bdf8, accent: 0x22d3ee, textColor: '#f8fafc', fontSize: '17px' },
      startDungeon
    );

    // Linha intermediária: Câmara do Chefe (Varkul) e Arena de Treino
    makeButton(
      width / 2 - 122,
      height - 170,
      234,
      44,
      'CHEFE: VARKUL',
      { fill: 0x7f1d1d, fillAlpha: 0.45, stroke: 0xef4444, accent: 0xf87171, textColor: '#fecaca', fontSize: '14px' },
      startBoss
    );
    makeButton(
      width / 2 + 122,
      height - 170,
      234,
      44,
      'ARENA DE TREINO',
      { fill: 0x1e293b, fillAlpha: 0.72, stroke: 0x64748b, accent: 0x94a3b8, textColor: '#e2e8f0', fontSize: '14px' },
      startArena
    );

    // Botão inferior: Árvore de Habilidades [T]
    const formatTreeLabel = (pts: number): string =>
      pts > 0 ? `ÁRVORE DE HABILIDADES [T]  •  +${pts} PTS` : 'ÁRVORE DE HABILIDADES [T]';

    const treeBtnLabel = makeButton(
      width / 2,
      height - 114,
      480,
      44,
      formatTreeLabel(playerBuildStore.getState().availablePoints),
      { fill: 0x1e293b, fillAlpha: 0.72, stroke: 0xfacc15, accent: 0xfacc15, textColor: '#fef08a', fontSize: '15px' },
      toggleSkillTree
    );

    this.unsubBuild = eventBus.on('build:changed', ({ state }) => {
      treeBtnLabel.setText(formatTreeLabel(state.availablePoints));
    });

    const onEnterKey = (): void => {
      startDungeon();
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
        height - 54,
        `Assets offline: ${loadedCount}  |  WASD Mover • Click/J Leve • K Pesado • Q/E/R/F Skills • Space Esquiva • RightClick/L Parry • F Interagir • T Árvore`,
        {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#34d399',
        }
      )
      .setOrigin(0.5);
  }
}
