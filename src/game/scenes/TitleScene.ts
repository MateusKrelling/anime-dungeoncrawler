import Phaser from 'phaser';
import type { AssetManifest } from '@/types/assets';
import { eventBus } from '@/game/events/EventBus';
import { playerBuildStore } from '@/game/systems/PlayerBuildStore';
import { gameSession } from '@/game/systems/GameSession';
import { SAVE_SLOT_IDS, type SaveSlotId } from '@/game/systems/SaveManager';
import { skillTreeOverlay } from '@/game/ui/SkillTreeOverlay';
import { rpgMenuOverlay } from '@/game/ui/RpgMenuOverlay';

interface TitleSceneData {
  manifest?: AssetManifest;
}

export class TitleScene extends Phaser.Scene {
  private manifest?: AssetManifest;
  private unsubBuild: (() => void) | null = null;
  private unsubSession: (() => void) | null = null;

  constructor() {
    super({ key: 'TitleScene' });
  }

  init(data: TitleSceneData): void {
    this.manifest = data.manifest;
  }

  create(): void {
    const { width, height } = this.scale;
    skillTreeOverlay.ensureMounted();
    rpgMenuOverlay.ensureMounted();

    // Fundo estilizado holográfico VRMMO
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x070b14, 0x070b14, 0x0f172a, 0x16213e, 1);
    bg.fillRect(0, 0, width, height);

    bg.lineStyle(1, 0x38bdf8, 0.08);
    for (let x = 0; x <= width; x += 48) {
      bg.lineBetween(x, 0, x, height);
    }
    for (let y = 0; y <= height; y += 48) {
      bg.lineBetween(0, y, width, y);
    }

    this.add
      .text(width / 2, 62, 'AETHELGARD', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '50px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#0ea5e9',
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, 110, 'TORRE DAS CEM LÂMINAS  •  ANDAR 1: PRADARIA DE PEDRA & CATACUMBAS DE VALBANNA', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '13px',
        color: '#7dd3fc',
        letterSpacing: 2.0,
      })
      .setOrigin(0.5);

    // Exibe o protagonista
    if (this.textures.exists('hero-swordsman-idle')) {
      const hero = this.add.sprite(width / 2, height / 2 - 122, 'hero-swordsman-idle');
      hero.setScale(2.35);
      if (this.anims.exists('hero-swordsman-idle:loop')) {
        hero.play('hero-swordsman-idle:loop');
      }
    }

    // Banner vermelho de Permadeath Hardcore (visível apenas se o slot ativo estiver isDead)
    const deadBannerContainer = this.add.container(width / 2, height - 356);
    const deadBannerBg = this.add
      .rectangle(0, 0, 740, 42, 0x7f1d1d, 0.92)
      .setStrokeStyle(2, 0xef4444, 1);
    const deadBannerText = this.add
      .text(0, 0, 'PERSONAGEM PERDIDO EM AINCRAD — CRIE NOVO SAVE OU TROQUE DE SLOT', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fecaca',
        letterSpacing: 1.2,
      })
      .setOrigin(0.5);
    deadBannerContainer.add([deadBannerBg, deadBannerText]);
    deadBannerContainer.setDepth(20);

    const anyOverlayOpen = (): boolean => skillTreeOverlay.isOpen() || rpgMenuOverlay.isOpen();

    const startDungeon = (): void => {
      if (anyOverlayOpen() || gameSession.isActiveSlotDead()) return;
      this.scene.start('DungeonScene');
    };
    const startBoss = (): void => {
      if (anyOverlayOpen() || gameSession.isActiveSlotDead()) return;
      this.scene.start('BossScene');
    };
    const startArena = (): void => {
      if (anyOverlayOpen() || gameSession.isActiveSlotDead()) return;
      this.scene.start('CombatScene');
    };
    const toggleSkillTree = (): void => {
      if (rpgMenuOverlay.isOpen()) rpgMenuOverlay.close();
      eventBus.emit('ui:toggle-skill-tree', {});
    };
    const toggleRpgMenu = (): void => {
      if (skillTreeOverlay.isOpen()) skillTreeOverlay.close();
      eventBus.emit('ui:toggle-rpg-menu', { tab: 'save' });
    };

    const makeButton = (
      x: number,
      y: number,
      w: number,
      h: number,
      label: string,
      opts: { fill: number; fillAlpha: number; stroke: number; accent: number; textColor: string; fontSize?: string },
      onClick: () => void
    ): { container: Phaser.GameObjects.Container; rect: Phaser.GameObjects.Rectangle; text: Phaser.GameObjects.Text } => {
      const container = this.add.container(x, y);
      const rect = this.add.rectangle(0, 0, w, h, opts.fill, opts.fillAlpha).setStrokeStyle(2, opts.stroke, 0.92);
      const accent = this.add.rectangle(-w / 2 + 4, 0, 6, h - 8, opts.accent, 1);
      const text = this.add
        .text(0, 0, label, {
          fontFamily: 'Segoe UI, system-ui, sans-serif',
          fontSize: opts.fontSize ?? '15px',
          fontStyle: 'bold',
          color: opts.textColor,
          letterSpacing: 1.1,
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
      return { container, rect, text };
    };

    // Seletor compacto de Slot (1 / 2 / 3) e Modo de Morte
    const slotButtons: Array<{
      slotId: SaveSlotId;
      rect: Phaser.GameObjects.Rectangle;
      text: Phaser.GameObjects.Text;
    }> = [];

    SAVE_SLOT_IDS.forEach((slotId, index) => {
      const sx = width / 2 - 220 + index * 108;
      const sy = height - 302;
      const btn = makeButton(
        sx,
        sy,
        98,
        34,
        `SLOT ${index + 1}`,
        { fill: 0x0f172a, fillAlpha: 0.85, stroke: 0x38bdf8, accent: 0x38bdf8, textColor: '#e0f2fe', fontSize: '12px' },
        () => {
          gameSession.selectSlot(slotId);
        }
      );
      slotButtons.push({ slotId, rect: btn.rect, text: btn.text });
    });

    const modeBtn = makeButton(
      width / 2 + 152,
      height - 302,
      276,
      34,
      'MODO: LETHAL STANDARD',
      { fill: 0x1e293b, fillAlpha: 0.85, stroke: 0xfacc15, accent: 0xfacc15, textColor: '#fef08a', fontSize: '11px' },
      () => {
        if (gameSession.isActiveSlotDead()) {
          gameSession.resetActiveSlot('lethal_standard');
          return;
        }
        const cur = gameSession.getActiveSave().deathMode;
        gameSession.setDeathMode(cur === 'lethal_standard' ? 'aincrad_hardcore' : 'lethal_standard');
      }
    );

    // Botão principal: Andar 1 Completo
    const dungeonBtn = makeButton(
      width / 2,
      height - 238,
      540,
      50,
      'EXPLORAR ANDAR 1 — VALBANNA (ENTER)',
      { fill: 0x0ea5e9, fillAlpha: 0.24, stroke: 0x38bdf8, accent: 0x22d3ee, textColor: '#f8fafc', fontSize: '16px' },
      startDungeon
    );

    // Linha intermediária: Câmara do Chefe (Varkul) e Arena de Treino
    const bossBtn = makeButton(
      width / 2 - 138,
      height - 178,
      262,
      42,
      'CHEFE: VARKUL',
      { fill: 0x7f1d1d, fillAlpha: 0.45, stroke: 0xef4444, accent: 0xf87171, textColor: '#fecaca', fontSize: '14px' },
      startBoss
    );
    const arenaBtn = makeButton(
      width / 2 + 138,
      height - 178,
      262,
      42,
      'ARENA DE TREINO',
      { fill: 0x1e293b, fillAlpha: 0.72, stroke: 0x64748b, accent: 0x94a3b8, textColor: '#e2e8f0', fontSize: '14px' },
      startArena
    );

    // Linha inferior: Árvore de Habilidades [T] + Menu RPG / Save [I]
    const formatTreeLabel = (pts: number): string =>
      pts > 0 ? `ÁRVORE [T] (+${pts} PTS)` : 'ÁRVORE DE SKILLS [T]';

    const treeBtn = makeButton(
      width / 2 - 138,
      height - 122,
      262,
      42,
      formatTreeLabel(playerBuildStore.getState().availablePoints),
      { fill: 0x1e293b, fillAlpha: 0.72, stroke: 0xfacc15, accent: 0xfacc15, textColor: '#fef08a', fontSize: '13px' },
      toggleSkillTree
    );

    makeButton(
      width / 2 + 138,
      height - 122,
      262,
      42,
      'MENU RPG / SAVE [I]',
      { fill: 0x0f172a, fillAlpha: 0.82, stroke: 0x38bdf8, accent: 0x22d3ee, textColor: '#e0f2fe', fontSize: '13px' },
      toggleRpgMenu
    );

    const statusSummaryText = this.add
      .text(width / 2, height - 82, '', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '12px',
        color: '#cbd5e1',
      })
      .setOrigin(0.5);

    const refreshSessionUi = (): void => {
      const activeId = gameSession.getActiveSlotId();
      const save = gameSession.getActiveSave();
      const isDead = gameSession.isActiveSlotDead();
      const bonuses = gameSession.getEquipmentBonuses();
      const slots = gameSession.listSlots();

      deadBannerContainer.setVisible(isDead);
      dungeonBtn.container.setAlpha(isDead ? 0.35 : 1);
      bossBtn.container.setAlpha(isDead ? 0.35 : 1);
      arenaBtn.container.setAlpha(isDead ? 0.35 : 1);

      for (const sb of slotButtons) {
        const entry = slots.find((s) => s.slotId === sb.slotId);
        const slotDead = entry?.data?.deathMode === 'aincrad_hardcore' && entry.data.isDead === true;
        const isActive = sb.slotId === activeId;
        const num = sb.slotId.replace('slot-', '');
        sb.text.setText(slotDead ? `SLOT ${num} ✕` : `SLOT ${num}`);
        sb.rect.setStrokeStyle(2, slotDead ? 0xef4444 : isActive ? 0xfacc15 : 0x38bdf8, isActive ? 1 : 0.55);
        sb.rect.setFillStyle(isActive ? 0x0ea5e9 : 0x0f172a, isActive ? 0.32 : 0.82);
      }

      if (isDead) {
        modeBtn.text.setText('RESETAR SLOT PERDIDO');
        modeBtn.rect.setStrokeStyle(2, 0xef4444, 1);
        modeBtn.rect.setFillStyle(0x7f1d1d, 0.72);
      } else if (save.deathMode === 'aincrad_hardcore') {
        modeBtn.text.setText('MODO: AINCRAD HARDCORE (PERMADEATH)');
        modeBtn.rect.setStrokeStyle(2, 0xef4444, 1);
        modeBtn.rect.setFillStyle(0x7f1d1d, 0.45);
      } else {
        modeBtn.text.setText('MODO: LETHAL STANDARD');
        modeBtn.rect.setStrokeStyle(2, 0xfacc15, 0.92);
        modeBtn.rect.setFillStyle(0x1e293b, 0.85);
      }

      statusSummaryText.setText(
        `Slot ${activeId.replace('slot-', '')} • ${save.col} Col • Equip: +${bonuses.atkBonus} ATK / +${bonuses.defBonus} DEF • Chefes derrotados: ${save.defeatedBossIds.length}`
      );
    };

    refreshSessionUi();

    this.unsubBuild = eventBus.on('build:changed', ({ state }) => {
      treeBtn.text.setText(formatTreeLabel(state.availablePoints));
    });
    this.unsubSession = eventBus.on('session:changed', () => {
      refreshSessionUi();
    });

    const onEnterKey = (): void => {
      startDungeon();
    };
    const onTKey = (): void => {
      if (!anyOverlayOpen()) {
        toggleSkillTree();
      }
    };
    const onIKey = (): void => {
      if (!anyOverlayOpen()) {
        toggleRpgMenu();
      }
    };

    this.input.keyboard?.on('keydown-ENTER', onEnterKey);
    this.input.keyboard?.on('keydown-T', onTKey);
    this.input.keyboard?.on('keydown-I', onIKey);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-ENTER', onEnterKey);
      this.input.keyboard?.off('keydown-T', onTKey);
      this.input.keyboard?.off('keydown-I', onIKey);
      if (this.unsubBuild) {
        this.unsubBuild();
        this.unsubBuild = null;
      }
      if (this.unsubSession) {
        this.unsubSession();
        this.unsubSession = null;
      }
    });

    const loadedCount = this.manifest?.assets.length ?? 0;
    this.add
      .text(
        width / 2,
        height - 40,
        `Assets offline: ${loadedCount}  |  WASD Mover • Click/J Leve • K Pesado • Q/E/R/F Skills • Space Esquiva • RightClick/L Parry • H/C/V Cristais • I Menu • T Árvore`,
        {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#34d399',
        }
      )
      .setOrigin(0.5);
  }
}
