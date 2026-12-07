import Phaser from 'phaser';
import enemiesJson from '@/data/enemies.json';
import type { DerivedStats } from '@/types/combat';
import type { EnemyDefinition } from '@/types/entities';
import {
  DEFAULT_PLAYER_ATTRIBUTES,
  DODGE_COOLDOWN_MS,
  DODGE_DISTANCE_PX,
  DODGE_DURATION_MS,
  DODGE_IFRAME_START_MS,
  DODGE_IFRAMES_MS,
  EXPOSED_DURATION_MS,
  GUARD_BREAK_DURATION_MS,
  HITSTOP_CRIT_MS,
  HITSTOP_KILL_MS,
  HITSTOP_PARRY_MS,
  HITSTOP_SKILL_MS,
  PARRY_WINDOW_MS,
  POISE_REGEN_DELAY_MS,
  POISE_REGEN_RATE_RATIO,
  SP_GAIN_HEAVY_HIT,
  SP_GAIN_LIGHT_HIT,
  SP_GAIN_PERFECT_PARRY,
  STAGGER_DURATION_MS,
  STAMINA_COST_DODGE,
  STAMINA_COST_HEAVY,
  STAMINA_COST_LIGHT,
  STAMINA_REGEN_DELAY_MS,
  calculateDamage,
  computeBlockStaminaCost,
  computeDerivedStats,
  computeSpRegenPerSec,
  computeStaminaRegenPerSec,
} from '@/game/systems/CombatFormulas';
import { eventBus, type SkillSlotHudState } from '@/game/events/EventBus';
import { CombatHud } from '@/game/ui/CombatHud';

interface EnemiesDataFile {
  schemaVersion: number;
  enemies: EnemyDefinition[];
}

type PlayerActionState =
  | 'idle'
  | 'attack_startup'
  | 'attack_active'
  | 'attack_recovery'
  | 'skill_startup'
  | 'skill_active'
  | 'post_motion_lock'
  | 'dodge'
  | 'guard_break'
  | 'dead';

interface ActivePlayerAttack {
  id: string;
  motionValue: number;
  basePoiseDamage: number;
  range: number;
  arcHalfRad: number;
  isSwordSkill: boolean;
  isHeavy: boolean;
  startupMs: number;
  activeMs: number;
  recoveryMs: number;
  dashSpeed: number;
  auraColor: number;
  spGainOnHit: number;
  hitEnemyIds: Set<number>;
  isAoeBurst?: boolean;
}

type EnemyAiState =
  | 'chase'
  | 'strafe'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'staggered'
  | 'exposed'
  | 'dead';

interface EnemyEntity {
  uid: number;
  def: EnemyDefinition;
  bodyObj: Phaser.Physics.Arcade.Image;
  visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  usesSprite: boolean;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  aiState: EnemyAiState;
  stateTimerMs: number;
  attackCooldownMs: number;
  strafeDir: number;
  aimAngle: number;
  isCrimsonAttack: boolean;
  telegraphDurationMs: number;
  attackHasHit: boolean;
  exposedTimerMs: number;
  staggerTimerMs: number;
  timeSinceHitMs: number;
  telegraphGfx: Phaser.GameObjects.Graphics;
  telegraphSprite?: Phaser.GameObjects.Sprite;
  barGfx: Phaser.GameObjects.Graphics;
  statusLabel: Phaser.GameObjects.Text;
}

interface SwordSkillConfig {
  id: 'skill-slant' | 'skill-sonic-leap';
  key: 'Q' | 'E';
  name: string;
  spCost: number;
  cooldownMs: number;
  auraHex: string;
  auraNum: number;
  motionValue: number;
  poiseDamage: number;
  startupMs: number;
  activeMs: number;
  postMotionLockMs: number;
  range: number;
  arcHalfRad: number;
  dashSpeed: number;
  isAoeBurst: boolean;
}

const SWORD_SKILLS: readonly SwordSkillConfig[] = [
  {
    id: 'skill-slant',
    key: 'Q',
    name: 'Slant',
    spCost: 18,
    cooldownMs: 4000,
    auraHex: '#38bdf8',
    auraNum: 0x38bdf8,
    motionValue: 1.85,
    poiseDamage: 42,
    startupMs: 120,
    activeMs: 110,
    postMotionLockMs: 280,
    range: 108,
    arcHalfRad: Phaser.Math.DegToRad(70),
    dashSpeed: 280,
    isAoeBurst: false,
  },
  {
    id: 'skill-sonic-leap',
    key: 'E',
    name: 'Sonic Leap',
    spCost: 28,
    cooldownMs: 7000,
    auraHex: '#facc15',
    auraNum: 0xfacc15,
    motionValue: 2.4,
    poiseDamage: 68,
    startupMs: 150,
    activeMs: 220,
    postMotionLockMs: 380,
    range: 118,
    arcHalfRad: Math.PI,
    dashSpeed: 760,
    isAoeBurst: true,
  },
];

const ARENA_WIDTH = 1280;
const ARENA_HEIGHT = 720;
const WALL_THICKNESS = 44;

export class CombatScene extends Phaser.Scene {
  private hud: CombatHud | null = null;
  private unsubAction: (() => void) | null = null;

  // Física e obstáculos
  private wallsGroup!: Phaser.Physics.Arcade.StaticGroup;

  // Jogador
  private playerStats!: DerivedStats;
  private playerBody!: Phaser.Physics.Arcade.Image;
  private playerVisual!: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  private playerUsesSprite = false;
  private playerFallbackSword: Phaser.GameObjects.Rectangle | null = null;
  private playerAuraGfx!: Phaser.GameObjects.Graphics;

  private playerHp = 0;
  private playerStamina = 0;
  private playerSp = 0;
  private playerPoise = 0;
  private playerAimAngle = 0;
  private playerState: PlayerActionState = 'idle';
  private playerStateTimerMs = 0;
  private staminaRegenDelayTimerMs = 0;
  private dodgeCooldownTimerMs = 0;
  private dodgeElapsedMs = 0;
  private dodgeDirX = 1;
  private dodgeDirY = 0;
  private dodgeAfterimageAccMs = 0;

  // Bloqueio e Parry
  private isGuardHeld = false;
  private parryWindowTimerMs = 0;

  // Combo & Ataques
  private lightComboStep = 0;
  private lightComboResetTimerMs = 0;
  private currentAttack: ActivePlayerAttack | null = null;
  private skillCooldowns: Record<string, number> = {};

  // Estatísticas da Arena
  private hitstopTimerMs = 0;
  private comboCount = 0;
  private comboDecayTimerMs = 0;
  private maxCombo = 0;
  private parriesLanded = 0;
  private enemiesDefeated = 0;
  private totalEnemies = 0;
  private combatElapsedMs = 0;
  private combatEnded = false;
  private hudEmitAccumulatorMs = 0;

  // Inimigos
  private enemies: EnemyEntity[] = [];
  private nextEnemyUid = 1;

  // Controles
  private keys!: {
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    j: Phaser.Input.Keyboard.Key;
    k: Phaser.Input.Keyboard.Key;
    l: Phaser.Input.Keyboard.Key;
    q: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    one: Phaser.Input.Keyboard.Key;
    two: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
  };
  private lastPointerWorld = new Phaser.Math.Vector2(ARENA_WIDTH / 2 + 100, ARENA_HEIGHT / 2);
  private pointerActive = false;

  constructor() {
    super({ key: 'CombatScene' });
  }

  create(): void {
    this.resetState();
    this.ensureDummyPhysicsTexture();
    this.buildArena();
    this.createPlayer();
    this.spawnArenaEnemies();
    this.setupInput();
    this.setupHud();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupScene();
    });

    this.emitHudState();
  }

  private resetState(): void {
    this.playerStats = computeDerivedStats(DEFAULT_PLAYER_ATTRIBUTES);
    this.playerHp = this.playerStats.maxHp;
    this.playerStamina = this.playerStats.maxStamina;
    this.playerSp = this.playerStats.maxSp;
    this.playerPoise = this.playerStats.maxPoise;
    this.playerAimAngle = 0;
    this.playerState = 'idle';
    this.playerStateTimerMs = 0;
    this.staminaRegenDelayTimerMs = 0;
    this.dodgeCooldownTimerMs = 0;
    this.dodgeElapsedMs = 0;
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;
    this.lightComboStep = 0;
    this.lightComboResetTimerMs = 0;
    this.currentAttack = null;
    this.skillCooldowns = {
      'skill-slant': 0,
      'skill-sonic-leap': 0,
    };
    this.hitstopTimerMs = 0;
    this.comboCount = 0;
    this.comboDecayTimerMs = 0;
    this.maxCombo = 0;
    this.parriesLanded = 0;
    this.enemiesDefeated = 0;
    this.combatElapsedMs = 0;
    this.combatEnded = false;
    this.hudEmitAccumulatorMs = 0;
    this.enemies = [];
    this.nextEnemyUid = 1;
  }

  private ensureDummyPhysicsTexture(): void {
    if (this.textures.exists('__combat_px')) return;
    const gfx = this.make.graphics({ x: 0, y: 0 });
    gfx.fillStyle(0xffffff, 1);
    gfx.fillRect(0, 0, 4, 4);
    gfx.generateTexture('__combat_px', 4, 4);
    gfx.destroy();
  }

  private buildArena(): void {
    this.physics.world.setBounds(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Piso da Catacumba
    if (this.textures.exists('tile-dungeon-stone')) {
      this.add
        .tileSprite(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, ARENA_WIDTH, ARENA_HEIGHT, 'tile-dungeon-stone')
        .setDepth(0);
      // Vinheta atmosférica sutil sobre o piso
      const shade = this.add.graphics().setDepth(1);
      shade.fillStyle(0x070b14, 0.28);
      shade.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    } else {
      const floor = this.add.graphics().setDepth(0);
      floor.fillStyle(0x131c2e, 1);
      floor.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      // Lajotas de pedra azul-acinzentada estilo catacumba
      const tileSize = 64;
      for (let y = WALL_THICKNESS; y < ARENA_HEIGHT - WALL_THICKNESS; y += tileSize) {
        for (let x = WALL_THICKNESS; x < ARENA_WIDTH - WALL_THICKNESS; x += tileSize) {
          const checker = ((x / tileSize) + (y / tileSize)) % 2 === 0;
          floor.fillStyle(checker ? 0x1e293b : 0x192334, 1);
          floor.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
          floor.lineStyle(1, 0x334155, 0.45);
          floor.strokeRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
        }
      }

      // Círculo rúnico central discreto da arena
      floor.lineStyle(2, 0x38bdf8, 0.14);
      floor.strokeCircle(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 130);
      floor.lineStyle(1, 0x38bdf8, 0.1);
      floor.strokeCircle(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 165);
    }

    // Paredes perimetrais + 4 pilares estratégicos
    this.wallsGroup = this.physics.add.staticGroup();

    const addSolidBlock = (x: number, y: number, w: number, h: number, isPillar: boolean): void => {
      const collider = this.wallsGroup.create(x, y, '__combat_px') as Phaser.Physics.Arcade.Image;
      collider.setVisible(false);
      collider.setDisplaySize(w, h);
      collider.refreshBody();

      if (this.textures.exists('tile-dungeon-wall')) {
        this.add.tileSprite(x, y, w, h, 'tile-dungeon-wall').setDepth(4);
      } else {
        const g = this.add.graphics().setDepth(4);
        // Sombra projetada
        g.fillStyle(0x020617, 0.55);
        g.fillRect(x - w / 2 + 6, y - h / 2 + 8, w, h);
        // Corpo de pedra
        g.fillStyle(isPillar ? 0x334155 : 0x1e293b, 1);
        g.fillRect(x - w / 2, y - h / 2, w, h);
        // Topo iluminado 3/4
        g.fillStyle(isPillar ? 0x475569 : 0x2b3a4f, 1);
        g.fillRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, Math.max(8, h - 14));
        g.lineStyle(2, isPillar ? 0x64748b : 0x38bdf8, isPillar ? 0.65 : 0.25);
        g.strokeRect(x - w / 2, y - h / 2, w, h);
      }
    };

    // Bordas
    addSolidBlock(ARENA_WIDTH / 2, WALL_THICKNESS / 2, ARENA_WIDTH, WALL_THICKNESS, false);
    addSolidBlock(
      ARENA_WIDTH / 2,
      ARENA_HEIGHT - WALL_THICKNESS / 2,
      ARENA_WIDTH,
      WALL_THICKNESS,
      false
    );
    addSolidBlock(WALL_THICKNESS / 2, ARENA_HEIGHT / 2, WALL_THICKNESS, ARENA_HEIGHT, false);
    addSolidBlock(
      ARENA_WIDTH - WALL_THICKNESS / 2,
      ARENA_HEIGHT / 2,
      WALL_THICKNESS,
      ARENA_HEIGHT,
      false
    );

    // 4 Pilares estratégicos de cobertura/corredor
    const pillarCoords: ReadonlyArray<readonly [number, number]> = [
      [340, 230],
      [940, 230],
      [340, 490],
      [940, 490],
    ];
    for (const [px, py] of pillarCoords) {
      addSolidBlock(px, py, 64, 64, true);
    }

    // Tochas decorativas nos cantos com brilho âmbar suave
    const torchPositions: ReadonlyArray<readonly [number, number]> = [
      [84, 84],
      [ARENA_WIDTH - 84, 84],
      [84, ARENA_HEIGHT - 84],
      [ARENA_WIDTH - 84, ARENA_HEIGHT - 84],
    ];
    for (const [tx, ty] of torchPositions) {
      const glow = this.add.circle(tx, ty, 38, 0xf59e0b, 0.14).setDepth(2);
      this.add.circle(tx, ty, 6, 0xfbbf24, 0.9).setDepth(5);
      this.tweens.add({
        targets: glow,
        alpha: { from: 0.1, to: 0.22 },
        scale: { from: 0.92, to: 1.08 },
        duration: 750 + Math.random() * 300,
        yoyo: true,
        repeat: -1,
      });
    }
  }

  private createPlayer(): void {
    const startX = 200;
    const startY = ARENA_HEIGHT / 2;

    this.playerBody = this.physics.add.image(startX, startY, '__combat_px');
    this.playerBody.setVisible(false);
    const body = this.playerBody.body as Phaser.Physics.Arcade.Body;
    body.setCircle(18, -16, -16);
    body.setCollideWorldBounds(true);

    this.physics.add.collider(this.playerBody, this.wallsGroup);

    this.playerAuraGfx = this.add.graphics().setDepth(9);

    if (this.textures.exists('hero-swordsman-idle')) {
      this.playerUsesSprite = true;
      const sprite = this.add.sprite(startX, startY, 'hero-swordsman-idle').setDepth(10);
      sprite.setScale(1.35);
      if (this.anims.exists('hero-swordsman-idle:loop')) {
        sprite.play('hero-swordsman-idle:loop');
      }
      this.playerVisual = sprite;
    } else {
      this.playerUsesSprite = false;
      const container = this.add.container(startX, startY).setDepth(10);
      const shadow = this.add.ellipse(0, 18, 34, 14, 0x020617, 0.55);
      const cloak = this.add.triangle(0, 4, -18, 16, 18, 16, 0, -18, 0x0f172a).setStrokeStyle(2, 0x38bdf8, 0.85);
      const torso = this.add.circle(0, -2, 13, 0x1e293b).setStrokeStyle(2, 0x94a3b8);
      const head = this.add.circle(0, -14, 9, 0xf1f5f9).setStrokeStyle(1.5, 0x0f172a);
      const hair = this.add.arc(0, -16, 9, 190, 350, false, 0x0f172a);
      const sword = this.add.rectangle(18, 0, 30, 5, 0xe0f2fe).setStrokeStyle(1, 0x38bdf8);
      sword.setOrigin(0.15, 0.5);
      this.playerFallbackSword = sword;
      container.add([shadow, cloak, torso, head, hair, sword]);
      this.playerVisual = container;
    }
  }

  private spawnArenaEnemies(): void {
    const data = enemiesJson as EnemiesDataFile;
    const findDef = (id: string): EnemyDefinition => {
      const found = data.enemies.find((e) => e.id === id);
      if (found) return found;
      return {
        id,
        name: id === 'ruin-stalker' ? 'Espreitador das Ruínas' : 'Batedor Kobold',
        floor: 1,
        tier: 'common',
        maxHp: id === 'ruin-stalker' ? 150 : 165,
        atk: id === 'ruin-stalker' ? 118 : 108,
        def: id === 'ruin-stalker' ? 14 : 18,
        poise: id === 'ruin-stalker' ? 35 : 45,
        moveSpeed: id === 'ruin-stalker' ? 165 : 138,
        expReward: 40,
        colReward: 24,
        spriteAssetId: id,
        telegraphMs: id === 'ruin-stalker' ? 600 : 550,
      };
    };

    const spawns: ReadonlyArray<{ def: EnemyDefinition; x: number; y: number }> = [
      { def: findDef('kobold-scout'), x: 960, y: 170 },
      { def: findDef('kobold-scout'), x: 960, y: 550 },
      { def: findDef('ruin-stalker'), x: 1090, y: 360 },
    ];

    this.totalEnemies = spawns.length;

    for (const spawn of spawns) {
      const enemy = this.createEnemyEntity(spawn.def, spawn.x, spawn.y);
      this.enemies.push(enemy);
    }

    // Colisão entre inimigos para não empilharem perfeitamente
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i];
        const b = this.enemies[j];
        if (a && b) {
          this.physics.add.collider(a.bodyObj, b.bodyObj);
        }
      }
    }
  }

  private createEnemyEntity(def: EnemyDefinition, x: number, y: number): EnemyEntity {
    const bodyObj = this.physics.add.image(x, y, '__combat_px');
    bodyObj.setVisible(false);
    const body = bodyObj.body as Phaser.Physics.Arcade.Body;
    body.setCircle(18, -16, -16);
    body.setCollideWorldBounds(true);

    this.physics.add.collider(bodyObj, this.wallsGroup);

    let visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
    let usesSprite = false;

    if (this.textures.exists(def.spriteAssetId)) {
      usesSprite = true;
      const sp = this.add.sprite(x, y, def.spriteAssetId).setDepth(10);
      sp.setScale(1.3);
      const loopKey = `${def.spriteAssetId}:loop`;
      if (this.anims.exists(loopKey)) {
        sp.play(loopKey);
      }
      visual = sp;
    } else {
      const isStalker = def.id === 'ruin-stalker';
      const container = this.add.container(x, y).setDepth(10);
      const shadow = this.add.ellipse(0, 18, 34, 14, 0x020617, 0.55);
      const bodyColor = isStalker ? 0x4c1d95 : 0x7c2d12;
      const accentColor = isStalker ? 0xf43f5e : 0xf59e0b;
      const silhouette = isStalker
        ? this.add.polygon(0, 0, [0, -20, 18, 4, 10, 18, -10, 18, -18, 4], bodyColor).setStrokeStyle(2, accentColor)
        : this.add.circle(0, 0, 17, bodyColor).setStrokeStyle(2, accentColor);
      const eyes = this.add.rectangle(6, -6, 10, 4, accentColor);
      const weapon = this.add.rectangle(16, 4, 18, 5, 0xcbd5e1);
      container.add([shadow, silhouette, eyes, weapon]);
      visual = container;
    }

    const telegraphGfx = this.add.graphics().setDepth(6);
    const barGfx = this.add.graphics().setDepth(15);
    const statusLabel = this.add
      .text(x, y - 48, '', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fef08a',
        stroke: '#020617',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(16)
      .setVisible(false);

    return {
      uid: this.nextEnemyUid++,
      def,
      bodyObj,
      visual,
      usesSprite,
      hp: def.maxHp,
      maxHp: def.maxHp,
      poise: def.poise,
      maxPoise: def.poise,
      aiState: 'chase',
      stateTimerMs: 0,
      attackCooldownMs: 600 + Math.random() * 500,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      aimAngle: Math.PI,
      isCrimsonAttack: def.id === 'ruin-stalker',
      telegraphDurationMs: def.telegraphMs,
      attackHasHit: false,
      exposedTimerMs: 0,
      staggerTimerMs: 0,
      timeSinceHitMs: 0,
      telegraphGfx,
      barGfx,
      statusLabel,
    };
  }

  private setupInput(): void {
    this.input.mouse?.disableContextMenu();

    const kb = this.input.keyboard;
    if (!kb) return;

    this.keys = {
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      j: kb.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      k: kb.addKey(Phaser.Input.Keyboard.KeyCodes.K),
      l: kb.addKey(Phaser.Input.Keyboard.KeyCodes.L),
      q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      one: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      two: kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      shift: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
    };

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.lastPointerWorld.set(pointer.worldX, pointer.worldY);
      this.pointerActive = true;
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.combatEnded) return;
      this.lastPointerWorld.set(pointer.worldX, pointer.worldY);
      this.pointerActive = true;

      if (pointer.rightButtonDown()) {
        this.beginGuardOrParry();
      } else if (pointer.leftButtonDown()) {
        if (this.keys.shift.isDown) {
          this.tryHeavyAttack();
        } else {
          this.tryLightAttack();
        }
      }
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.button === 2) {
        this.isGuardHeld = false;
      }
    });
  }

  private setupHud(): void {
    this.hud = new CombatHud();
    this.hud.mount();

    this.unsubAction = eventBus.on('combat:action-request', ({ action }) => {
      if (action === 'restart') {
        this.scene.restart();
      } else if (action === 'title') {
        this.scene.start('TitleScene');
      }
    });
  }

  private cleanupScene(): void {
    if (this.unsubAction) {
      this.unsubAction();
      this.unsubAction = null;
    }
    if (this.hud) {
      this.hud.destroy();
      this.hud = null;
    }
  }

  update(_time: number, rawDelta: number): void {
    const delta = Math.min(rawDelta, 50);

    // Hitstop congela o combate mas preserva o screen shake
    if (this.hitstopTimerMs > 0) {
      this.hitstopTimerMs = Math.max(0, this.hitstopTimerMs - delta);
      this.setEntityVelocitiesPaused();
      return;
    }

    if (!this.combatEnded) {
      this.combatElapsedMs += delta;
      this.handleKeyboardTriggers();
      this.updatePlayer(delta);
      this.updateEnemies(delta);
      this.checkCombatOutcome();
    } else {
      this.setEntityVelocitiesPaused();
    }

    this.syncVisuals();

    this.hudEmitAccumulatorMs += delta;
    if (this.hudEmitAccumulatorMs >= 50) {
      this.hudEmitAccumulatorMs = 0;
      this.emitHudState();
    }
  }

  private setEntityVelocitiesPaused(): void {
    const pBody = this.playerBody.body as Phaser.Physics.Arcade.Body;
    pBody.setVelocity(0, 0);
    for (const enemy of this.enemies) {
      const eBody = enemy.bodyObj.body as Phaser.Physics.Arcade.Body;
      eBody.setVelocity(0, 0);
    }
  }

  private handleKeyboardTriggers(): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.j)) {
      this.tryLightAttack();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.k)) {
      this.tryHeavyAttack();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.q) || Phaser.Input.Keyboard.JustDown(this.keys.one)) {
      const slant = SWORD_SKILLS[0];
      if (slant) this.trySwordSkill(slant);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.e) || Phaser.Input.Keyboard.JustDown(this.keys.two)) {
      const sonic = SWORD_SKILLS[1];
      if (sonic) this.trySwordSkill(sonic);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.space)) {
      this.tryDodge();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.l)) {
      this.beginGuardOrParry();
    }
    if (Phaser.Input.Keyboard.JustUp(this.keys.l)) {
      this.isGuardHeld = false;
    }
  }

  private getMoveInputVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.a.isDown || this.keys.left.isDown) x -= 1;
    if (this.keys.d.isDown || this.keys.right.isDown) x += 1;
    if (this.keys.w.isDown || this.keys.up.isDown) y -= 1;
    if (this.keys.s.isDown || this.keys.down.isDown) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = Math.SQRT1_2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  private canStartOffense(): boolean {
    if (this.playerState === 'idle') return true;
    // Permite encadear ataque leve durante recovery de ataque leve
    if (
      this.playerState === 'attack_recovery' &&
      this.currentAttack &&
      !this.currentAttack.isHeavy &&
      !this.currentAttack.isSwordSkill &&
      this.playerStateTimerMs <= 105
    ) {
      return true;
    }
    return false;
  }

  private canCancelIntoDefense(): boolean {
    if (this.playerState === 'idle') return true;
    // Esquiva e Bloqueio cancelam recovery de ataques leves 1 e 2 (GDD 3.1)
    if (
      this.playerState === 'attack_recovery' &&
      this.currentAttack &&
      !this.currentAttack.isHeavy &&
      !this.currentAttack.isSwordSkill &&
      this.lightComboStep < 3
    ) {
      return true;
    }
    return false;
  }

  private beginGuardOrParry(): void {
    if (!this.canCancelIntoDefense()) return;
    if (this.playerState !== 'idle') {
      this.playerState = 'idle';
      this.currentAttack = null;
    }
    this.isGuardHeld = true;
    this.parryWindowTimerMs = PARRY_WINDOW_MS;
    this.playPlayerSpriteAnim('hero-swordsman-parry', false);
  }

  private tryDodge(): void {
    if (this.dodgeCooldownTimerMs > 0) return;
    if (!this.canCancelIntoDefense()) return;
    if (this.playerStamina < STAMINA_COST_DODGE) return;

    this.spendStamina(STAMINA_COST_DODGE);
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;
    this.currentAttack = null;

    const move = this.getMoveInputVector();
    if (move.x !== 0 || move.y !== 0) {
      this.dodgeDirX = move.x;
      this.dodgeDirY = move.y;
    } else {
      this.dodgeDirX = Math.cos(this.playerAimAngle);
      this.dodgeDirY = Math.sin(this.playerAimAngle);
    }

    this.playerState = 'dodge';
    this.playerStateTimerMs = DODGE_DURATION_MS;
    this.dodgeElapsedMs = 0;
    this.dodgeAfterimageAccMs = 0;
    this.dodgeCooldownTimerMs = DODGE_DURATION_MS + DODGE_COOLDOWN_MS;

    this.playPlayerSpriteAnim('hero-swordsman-dodge', false);
  }

  private tryLightAttack(): void {
    if (!this.canStartOffense()) return;
    if (this.playerStamina < STAMINA_COST_LIGHT) return;

    this.spendStamina(STAMINA_COST_LIGHT);
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;

    this.lightComboStep = this.lightComboResetTimerMs > 0 ? (this.lightComboStep % 3) + 1 : 1;
    this.lightComboResetTimerMs = 620;

    const specs: Record<number, { mv: number; poise: number; start: number; active: number; rec: number; range: number; arc: number }> = {
      1: { mv: 1.0, poise: 18, start: 95, active: 80, rec: 145, range: 82, arc: Phaser.Math.DegToRad(58) },
      2: { mv: 1.05, poise: 20, start: 90, active: 80, rec: 155, range: 84, arc: Phaser.Math.DegToRad(62) },
      3: { mv: 1.25, poise: 28, start: 125, active: 90, rec: 220, range: 94, arc: Phaser.Math.DegToRad(72) },
    };
    const chosen = specs[this.lightComboStep] ?? specs[1]!;

    this.startAttack({
      id: `light-${this.lightComboStep}`,
      motionValue: chosen.mv,
      basePoiseDamage: chosen.poise,
      range: chosen.range,
      arcHalfRad: chosen.arc,
      isSwordSkill: false,
      isHeavy: false,
      startupMs: chosen.start,
      activeMs: chosen.active,
      recoveryMs: chosen.rec,
      dashSpeed: 125,
      auraColor: 0xe0f2fe,
      spGainOnHit: SP_GAIN_LIGHT_HIT,
      hitEnemyIds: new Set(),
    });
  }

  private tryHeavyAttack(): void {
    if (!this.canStartOffense()) return;
    if (this.playerStamina < STAMINA_COST_HEAVY) return;

    this.spendStamina(STAMINA_COST_HEAVY);
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;
    this.lightComboStep = 0;

    this.startAttack({
      id: 'heavy-cleave',
      motionValue: 1.65,
      basePoiseDamage: 55,
      range: 98,
      arcHalfRad: Phaser.Math.DegToRad(78),
      isSwordSkill: false,
      isHeavy: true,
      startupMs: 230,
      activeMs: 100,
      recoveryMs: 280,
      dashSpeed: 155,
      auraColor: 0xfbbf24,
      spGainOnHit: SP_GAIN_HEAVY_HIT,
      hitEnemyIds: new Set(),
    });
  }

  private trySwordSkill(skill: SwordSkillConfig): void {
    if (this.playerState !== 'idle') return;
    const currentCd = this.skillCooldowns[skill.id] ?? 0;
    if (currentCd > 0) return;
    if (this.playerSp < skill.spCost) return;

    this.playerSp = Math.max(0, this.playerSp - skill.spCost);
    this.skillCooldowns[skill.id] = skill.cooldownMs;
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;
    this.lightComboStep = 0;

    // Flash geométrico de pré-ativação de Sword Skill estilo SAO
    this.spawnSkillActivationRing(this.playerBody.x, this.playerBody.y, skill.auraNum);
    this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 42, skill.name.toUpperCase(), skill.auraHex, 15);

    this.currentAttack = {
      id: skill.id,
      motionValue: skill.motionValue,
      basePoiseDamage: skill.poiseDamage,
      range: skill.range,
      arcHalfRad: skill.arcHalfRad,
      isSwordSkill: true,
      isHeavy: false,
      startupMs: skill.startupMs,
      activeMs: skill.activeMs,
      recoveryMs: skill.postMotionLockMs,
      dashSpeed: skill.dashSpeed,
      auraColor: skill.auraNum,
      spGainOnHit: 0,
      hitEnemyIds: new Set(),
      isAoeBurst: skill.isAoeBurst,
    };

    this.playerState = 'skill_startup';
    this.playerStateTimerMs = skill.startupMs;
    this.playPlayerSpriteAnim('hero-swordsman-skill', false);
  }

  private startAttack(attack: ActivePlayerAttack): void {
    this.currentAttack = attack;
    this.playerState = 'attack_startup';
    this.playerStateTimerMs = attack.startupMs;
    this.playPlayerSpriteAnim('hero-swordsman-attack', false);
  }

  private spendStamina(amount: number): void {
    this.playerStamina = Math.max(0, this.playerStamina - amount);
    this.staminaRegenDelayTimerMs = STAMINA_REGEN_DELAY_MS;
  }

  private updatePlayer(delta: number): void {
    const body = this.playerBody.body as Phaser.Physics.Arcade.Body;
    const dtSec = delta / 1000;

    // Cooldowns & Timers
    if (this.dodgeCooldownTimerMs > 0) {
      this.dodgeCooldownTimerMs = Math.max(0, this.dodgeCooldownTimerMs - delta);
    }
    if (this.parryWindowTimerMs > 0) {
      this.parryWindowTimerMs = Math.max(0, this.parryWindowTimerMs - delta);
    }
    if (this.lightComboResetTimerMs > 0) {
      this.lightComboResetTimerMs = Math.max(0, this.lightComboResetTimerMs - delta);
    }
    if (this.comboDecayTimerMs > 0) {
      this.comboDecayTimerMs = Math.max(0, this.comboDecayTimerMs - delta);
      if (this.comboDecayTimerMs === 0) {
        this.comboCount = 0;
      }
    }
    for (const skill of SWORD_SKILLS) {
      const cd = this.skillCooldowns[skill.id] ?? 0;
      if (cd > 0) {
        this.skillCooldowns[skill.id] = Math.max(0, cd - delta);
      }
    }

    // Regeneração de Stamina e SP
    if (this.staminaRegenDelayTimerMs > 0) {
      this.staminaRegenDelayTimerMs = Math.max(0, this.staminaRegenDelayTimerMs - delta);
    } else if (this.playerState !== 'dodge') {
      const regen = computeStaminaRegenPerSec(DEFAULT_PLAYER_ATTRIBUTES.agi, this.isGuardHeld);
      this.playerStamina = Math.min(this.playerStats.maxStamina, this.playerStamina + regen * dtSec);
    }
    const spRegen = computeSpRegenPerSec(DEFAULT_PLAYER_ATTRIBUTES.foc);
    this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spRegen * dtSec);

    // Orientação para o mouse quando livre
    const move = this.getMoveInputVector();
    if (this.playerState === 'idle') {
      if (this.pointerActive) {
        this.playerAimAngle = Phaser.Math.Angle.Between(
          this.playerBody.x,
          this.playerBody.y,
          this.lastPointerWorld.x,
          this.lastPointerWorld.y
        );
      } else if (move.x !== 0 || move.y !== 0) {
        this.playerAimAngle = Math.atan2(move.y, move.x);
      }
    }

    // Máquina de estados do jogador
    switch (this.playerState) {
      case 'idle': {
        const speedMult = this.isGuardHeld ? 0.45 : 1.0;
        const vx = move.x * this.playerStats.moveSpeed * speedMult;
        const vy = move.y * this.playerStats.moveSpeed * speedMult;
        body.setVelocity(vx, vy);

        if (this.playerUsesSprite) {
          if (this.isGuardHeld) {
            this.playPlayerSpriteAnim('hero-swordsman-parry', true);
          } else if (move.x !== 0 || move.y !== 0) {
            this.playPlayerSpriteAnim('hero-swordsman-run', true);
          } else {
            this.playPlayerSpriteAnim('hero-swordsman-idle', true);
          }
        }
        break;
      }

      case 'dodge': {
        this.dodgeElapsedMs += delta;
        this.playerStateTimerMs -= delta;
        const dashSpeed = (DODGE_DISTANCE_PX / (DODGE_DURATION_MS / 1000)) * 1.15;
        body.setVelocity(this.dodgeDirX * dashSpeed, this.dodgeDirY * dashSpeed);

        this.dodgeAfterimageAccMs += delta;
        if (this.dodgeAfterimageAccMs >= 55) {
          this.dodgeAfterimageAccMs = 0;
          this.spawnAfterimage(this.playerBody.x, this.playerBody.y, 0x7dd3fc);
        }

        if (this.playerStateTimerMs <= 0) {
          this.playerState = 'idle';
          body.setVelocity(0, 0);
        }
        break;
      }

      case 'attack_startup': {
        this.playerStateTimerMs -= delta;
        body.setVelocity(0, 0);
        if (this.playerStateTimerMs <= 0 && this.currentAttack) {
          this.playerState = 'attack_active';
          this.playerStateTimerMs = this.currentAttack.activeMs;
          this.spawnSlashVfx(
            this.playerBody.x,
            this.playerBody.y,
            this.playerAimAngle,
            this.currentAttack.range,
            this.currentAttack.auraColor,
            this.currentAttack.isHeavy
          );
        }
        break;
      }

      case 'attack_active': {
        this.playerStateTimerMs -= delta;
        if (this.currentAttack) {
          body.setVelocity(
            Math.cos(this.playerAimAngle) * this.currentAttack.dashSpeed,
            Math.sin(this.playerAimAngle) * this.currentAttack.dashSpeed
          );
          this.resolvePlayerAttackHits(this.currentAttack);
        }
        if (this.playerStateTimerMs <= 0 && this.currentAttack) {
          this.playerState = 'attack_recovery';
          this.playerStateTimerMs = this.currentAttack.recoveryMs;
          body.setVelocity(0, 0);
        }
        break;
      }

      case 'attack_recovery': {
        this.playerStateTimerMs -= delta;
        body.setVelocity(0, 0);
        if (this.playerStateTimerMs <= 0) {
          this.playerState = 'idle';
          this.currentAttack = null;
        }
        break;
      }

      case 'skill_startup': {
        this.playerStateTimerMs -= delta;
        body.setVelocity(0, 0);
        if (this.playerStateTimerMs <= 0 && this.currentAttack) {
          this.playerState = 'skill_active';
          this.playerStateTimerMs = this.currentAttack.activeMs;
          if (!this.currentAttack.isAoeBurst) {
            this.spawnSlashVfx(
              this.playerBody.x,
              this.playerBody.y,
              this.playerAimAngle,
              this.currentAttack.range,
              this.currentAttack.auraColor,
              true
            );
          }
        }
        break;
      }

      case 'skill_active': {
        this.playerStateTimerMs -= delta;
        if (this.currentAttack) {
          body.setVelocity(
            Math.cos(this.playerAimAngle) * this.currentAttack.dashSpeed,
            Math.sin(this.playerAimAngle) * this.currentAttack.dashSpeed
          );
          this.dodgeAfterimageAccMs += delta;
          if (this.dodgeAfterimageAccMs >= 42) {
            this.dodgeAfterimageAccMs = 0;
            this.spawnAfterimage(this.playerBody.x, this.playerBody.y, this.currentAttack.auraColor);
          }
          if (!this.currentAttack.isAoeBurst) {
            this.resolvePlayerAttackHits(this.currentAttack);
          }
        }
        if (this.playerStateTimerMs <= 0 && this.currentAttack) {
          // Sonic Leap dispara explosão de impacto ao aterrissar do dash
          if (this.currentAttack.isAoeBurst) {
            this.spawnSonicLeapExplosion(this.playerBody.x, this.playerBody.y);
            this.resolvePlayerAttackHits(this.currentAttack);
            this.cameras.main.shake(150, 0.008);
          }
          // Entra em Post-Motion Lock vulnerável (GDD 3.2)
          this.playerState = 'post_motion_lock';
          this.playerStateTimerMs = this.currentAttack.recoveryMs;
          body.setVelocity(0, 0);
        }
        break;
      }

      case 'post_motion_lock':
      case 'guard_break': {
        this.playerStateTimerMs -= delta;
        body.setVelocity(0, 0);
        if (this.playerStateTimerMs <= 0) {
          this.playerState = 'idle';
          this.currentAttack = null;
        }
        break;
      }

      case 'dead': {
        body.setVelocity(0, 0);
        break;
      }
    }

    this.drawPlayerAura();
  }

  private isPlayerInvulnerable(): boolean {
    if (this.playerState !== 'dodge') return false;
    return (
      this.dodgeElapsedMs >= DODGE_IFRAME_START_MS &&
      this.dodgeElapsedMs <= DODGE_IFRAME_START_MS + DODGE_IFRAMES_MS
    );
  }

  private resolvePlayerAttackHits(attack: ActivePlayerAttack): void {
    for (const enemy of this.enemies) {
      if (enemy.aiState === 'dead' || attack.hitEnemyIds.has(enemy.uid)) continue;

      const dist = Phaser.Math.Distance.Between(
        this.playerBody.x,
        this.playerBody.y,
        enemy.bodyObj.x,
        enemy.bodyObj.y
      );
      if (dist > attack.range + 20) continue;

      if (!attack.isAoeBurst) {
        const angleToEnemy = Phaser.Math.Angle.Between(
          this.playerBody.x,
          this.playerBody.y,
          enemy.bodyObj.x,
          enemy.bodyObj.y
        );
        const angleDiff = Math.abs(Phaser.Math.Angle.Wrap(angleToEnemy - this.playerAimAngle));
        if (angleDiff > attack.arcHalfRad) continue;
      }

      attack.hitEnemyIds.add(enemy.uid);
      this.applyHitToEnemy(enemy, attack);
    }
  }

  private applyHitToEnemy(enemy: EnemyEntity, attack: ActivePlayerAttack): void {
    const isExposed = enemy.exposedTimerMs > 0;
    const isStaggered = enemy.staggerTimerMs > 0;

    const result = calculateDamage({
      attackerAtk: this.playerStats.atk,
      attackerStr: DEFAULT_PLAYER_ATTRIBUTES.str,
      attackerCritRate: this.playerStats.critRate,
      attackerCritMult: this.playerStats.critMult,
      motionValue: attack.motionValue,
      basePoiseDamage: attack.basePoiseDamage,
      targetDef: enemy.def.def,
      targetCurrentPoise: enemy.poise,
      isExposed,
      isStaggered,
    });

    enemy.hp = Math.max(0, enemy.hp - result.finalDamage);
    enemy.poise = Math.max(0, enemy.poise - result.poiseDamage);
    enemy.timeSinceHitMs = 0;

    // Ganho de SP em ataques básicos
    if (attack.spGainOnHit > 0) {
      this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + attack.spGainOnHit);
    }

    // Combo counter
    this.comboCount += 1;
    this.comboDecayTimerMs = 3200;
    if (this.comboCount > this.maxCombo) {
      this.maxCombo = this.comboCount;
    }

    // Knockback leve
    const pushAngle = Phaser.Math.Angle.Between(
      this.playerBody.x,
      this.playerBody.y,
      enemy.bodyObj.x,
      enemy.bodyObj.y
    );
    const eBody = enemy.bodyObj.body as Phaser.Physics.Arcade.Body;
    eBody.setVelocity(Math.cos(pushAngle) * 180, Math.sin(pushAngle) * 180);

    // Flash de impacto no inimigo
    if (enemy.usesSprite) {
      const sp = enemy.visual as Phaser.GameObjects.Sprite;
      sp.setTintFill(0xffffff);
      this.time.delayedCall(75, () => {
        if (enemy.aiState !== 'dead') sp.clearTint();
      });
    }

    // Número de dano estilizado
    let dmgColor = '#f8fafc';
    let dmgSize = 18;
    let label = `${result.finalDamage}`;
    if (isExposed) {
      dmgColor = '#22d3ee';
      dmgSize = 24;
      label = `${result.finalDamage}!!`;
    } else if (result.isCrit) {
      dmgColor = '#fde047';
      dmgSize = 23;
      label = `${result.finalDamage}!`;
    } else if (attack.isSwordSkill) {
      dmgColor = '#7dd3fc';
      dmgSize = 21;
    }

    this.spawnFloatingText(enemy.bodyObj.x, enemy.bodyObj.y - 26, label, dmgColor, dmgSize);

    // Hitstop + screen shake
    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
      this.hitstopTimerMs = Math.max(this.hitstopTimerMs, HITSTOP_KILL_MS);
      this.cameras.main.shake(170, 0.0085);
      return;
    }

    if (attack.isSwordSkill || result.isCrit || isExposed) {
      this.hitstopTimerMs = Math.max(
        this.hitstopTimerMs,
        attack.isSwordSkill ? HITSTOP_SKILL_MS : HITSTOP_CRIT_MS
      );
      this.cameras.main.shake(100, 0.0055);
    } else {
      this.cameras.main.shake(60, 0.0028);
    }

    // Quebra de postura (Stagger)
    if (result.poiseBroken && enemy.aiState !== 'exposed') {
      enemy.aiState = 'staggered';
      enemy.staggerTimerMs = STAGGER_DURATION_MS;
      enemy.telegraphGfx.clear();
      this.hideEnemyTelegraphSprite(enemy);
      enemy.poise = enemy.maxPoise;
      this.spawnFloatingText(enemy.bodyObj.x, enemy.bodyObj.y - 50, 'POSTURA QUEBRADA!', '#fbbf24', 13);
    }
  }

  private killEnemy(enemy: EnemyEntity): void {
    enemy.aiState = 'dead';
    enemy.telegraphGfx.clear();
    enemy.barGfx.clear();
    enemy.statusLabel.setVisible(false);
    this.hideEnemyTelegraphSprite(enemy);

    const eBody = enemy.bodyObj.body as Phaser.Physics.Arcade.Body;
    eBody.enable = false;

    const ex = enemy.bodyObj.x;
    const ey = enemy.bodyObj.y;

    enemy.visual.setVisible(false);
    this.enemiesDefeated += 1;

    // Estilhaçamento poligonal luminoso estilo SAO
    this.spawnPolygonalShatter(ex, ey, enemy.def.id === 'ruin-stalker' ? 0xf43f5e : 0x38bdf8);
  }

  private updateEnemies(delta: number): void {
    const dtSec = delta / 1000;

    for (const enemy of this.enemies) {
      if (enemy.aiState === 'dead') continue;

      const eBody = enemy.bodyObj.body as Phaser.Physics.Arcade.Body;

      // Regeneração de postura após 3s sem sofrer dano
      enemy.timeSinceHitMs += delta;
      if (enemy.timeSinceHitMs >= POISE_REGEN_DELAY_MS && enemy.poise < enemy.maxPoise) {
        enemy.poise = Math.min(
          enemy.maxPoise,
          enemy.poise + enemy.maxPoise * POISE_REGEN_RATE_RATIO * dtSec
        );
      }

      if (enemy.attackCooldownMs > 0) {
        enemy.attackCooldownMs = Math.max(0, enemy.attackCooldownMs - delta);
      }

      // Estado Exposto (pós-Parry)
      if (enemy.exposedTimerMs > 0) {
        enemy.exposedTimerMs = Math.max(0, enemy.exposedTimerMs - delta);
        eBody.setVelocity(0, 0);
        enemy.telegraphGfx.clear();
        this.hideEnemyTelegraphSprite(enemy);
        enemy.statusLabel.setText('EXPOSTO! (2.2x)');
        enemy.statusLabel.setColor('#22d3ee');
        enemy.statusLabel.setVisible(true);
        if (enemy.exposedTimerMs === 0) {
          enemy.aiState = 'chase';
          enemy.poise = enemy.maxPoise;
          enemy.statusLabel.setVisible(false);
        }
        this.drawEnemyBars(enemy);
        continue;
      }

      // Estado Aturdido (Stagger)
      if (enemy.staggerTimerMs > 0) {
        enemy.staggerTimerMs = Math.max(0, enemy.staggerTimerMs - delta);
        eBody.setVelocity(0, 0);
        enemy.telegraphGfx.clear();
        this.hideEnemyTelegraphSprite(enemy);
        enemy.statusLabel.setText('ATURDIDO!');
        enemy.statusLabel.setColor('#fde047');
        enemy.statusLabel.setVisible(true);
        if (enemy.staggerTimerMs === 0) {
          enemy.aiState = 'chase';
          enemy.statusLabel.setVisible(false);
        }
        this.drawEnemyBars(enemy);
        continue;
      }

      enemy.statusLabel.setVisible(false);

      const distToPlayer = Phaser.Math.Distance.Between(
        enemy.bodyObj.x,
        enemy.bodyObj.y,
        this.playerBody.x,
        this.playerBody.y
      );
      const angleToPlayer = Phaser.Math.Angle.Between(
        enemy.bodyObj.x,
        enemy.bodyObj.y,
        this.playerBody.x,
        this.playerBody.y
      );
      const isStalker = enemy.def.id === 'ruin-stalker';
      const engageRange = isStalker ? 165 : 88;

      switch (enemy.aiState) {
        case 'chase': {
          enemy.aimAngle = angleToPlayer;
          if (distToPlayer <= engageRange && enemy.attackCooldownMs <= 0) {
            this.beginEnemyTelegraph(enemy, angleToPlayer);
          } else if (distToPlayer <= engageRange + 35) {
            enemy.aiState = 'strafe';
            enemy.stateTimerMs = 550 + Math.random() * 450;
            enemy.strafeDir = Math.random() < 0.5 ? -1 : 1;
          } else {
            eBody.setVelocity(
              Math.cos(angleToPlayer) * enemy.def.moveSpeed,
              Math.sin(angleToPlayer) * enemy.def.moveSpeed
            );
          }
          break;
        }

        case 'strafe': {
          enemy.aimAngle = angleToPlayer;
          enemy.stateTimerMs -= delta;
          const perpAngle = angleToPlayer + (Math.PI / 2) * enemy.strafeDir;
          const strafeSpeed = enemy.def.moveSpeed * (isStalker ? 0.95 : 0.72);
          eBody.setVelocity(Math.cos(perpAngle) * strafeSpeed, Math.sin(perpAngle) * strafeSpeed);

          if (distToPlayer <= engageRange + 15 && enemy.attackCooldownMs <= 0) {
            this.beginEnemyTelegraph(enemy, angleToPlayer);
          } else if (enemy.stateTimerMs <= 0 || distToPlayer > engageRange + 95) {
            enemy.aiState = 'chase';
          }
          break;
        }

        case 'telegraph': {
          eBody.setVelocity(0, 0);
          enemy.stateTimerMs -= delta;
          const progress = Phaser.Math.Clamp(
            1 - enemy.stateTimerMs / enemy.telegraphDurationMs,
            0,
            1
          );
          this.drawEnemyTelegraph(enemy, progress);

          if (enemy.stateTimerMs <= 0) {
            enemy.telegraphGfx.clear();
            this.hideEnemyTelegraphSprite(enemy);
            enemy.aiState = 'attack';
            enemy.stateTimerMs = isStalker ? 200 : 120;
            enemy.attackHasHit = false;

            const lungeSpeed = isStalker ? 620 : 240;
            eBody.setVelocity(
              Math.cos(enemy.aimAngle) * lungeSpeed,
              Math.sin(enemy.aimAngle) * lungeSpeed
            );
          }
          break;
        }

        case 'attack': {
          enemy.stateTimerMs -= delta;
          if (!enemy.attackHasHit) {
            this.checkEnemyHitOnPlayer(enemy);
          }
          if (enemy.stateTimerMs <= 0) {
            eBody.setVelocity(0, 0);
            enemy.aiState = 'recover';
            enemy.stateTimerMs = isStalker ? 560 : 480;
            enemy.attackCooldownMs = isStalker ? 1350 : 1150;
          }
          break;
        }

        case 'recover': {
          eBody.setVelocity(0, 0);
          enemy.stateTimerMs -= delta;
          if (enemy.stateTimerMs <= 0) {
            enemy.aiState = 'chase';
          }
          break;
        }

        default:
          break;
      }

      this.drawEnemyBars(enemy);
    }
  }

  private beginEnemyTelegraph(enemy: EnemyEntity, angleToPlayer: number): void {
    const isStalker = enemy.def.id === 'ruin-stalker';
    enemy.aiState = 'telegraph';
    enemy.aimAngle = angleToPlayer;
    enemy.isCrimsonAttack = isStalker;
    enemy.telegraphDurationMs = enemy.def.telegraphMs;
    enemy.stateTimerMs = enemy.telegraphDurationMs;

    const eBody = enemy.bodyObj.body as Phaser.Physics.Arcade.Body;
    eBody.setVelocity(0, 0);

    // Exibe asset oficial de telegraph se carregado
    const vfxKey = enemy.isCrimsonAttack ? 'vfx-telegraph-crimson' : 'vfx-telegraph-amber';
    if (this.textures.exists(vfxKey)) {
      if (!enemy.telegraphSprite) {
        enemy.telegraphSprite = this.add.sprite(enemy.bodyObj.x, enemy.bodyObj.y, vfxKey).setDepth(7);
      }
      enemy.telegraphSprite.setPosition(enemy.bodyObj.x, enemy.bodyObj.y);
      enemy.telegraphSprite.setRotation(enemy.aimAngle);
      enemy.telegraphSprite.setVisible(true);
      const loopKey = `${vfxKey}:loop`;
      if (this.anims.exists(loopKey)) {
        enemy.telegraphSprite.play(loopKey, true);
      }
    }

    if (enemy.isCrimsonAttack) {
      this.spawnFloatingText(enemy.bodyObj.x, enemy.bodyObj.y - 46, '⚠ INDEFENSÁVEL', '#f87171', 12);
    }
  }

  private hideEnemyTelegraphSprite(enemy: EnemyEntity): void {
    if (enemy.telegraphSprite) {
      enemy.telegraphSprite.setVisible(false);
    }
  }

  private drawEnemyTelegraph(enemy: EnemyEntity, progress: number): void {
    const g = enemy.telegraphGfx;
    g.clear();

    const color = enemy.isCrimsonAttack ? 0xdc2626 : 0xf59e0b;
    const x = enemy.bodyObj.x;
    const y = enemy.bodyObj.y;

    // Brilho pulsante no inimigo
    g.lineStyle(3, color, 0.55 + progress * 0.45);
    g.strokeCircle(x, y, 24 + progress * 6);

    if (enemy.isCrimsonAttack) {
      // Retângulo de investida carmesim (155 x 46)
      const length = 155;
      const halfW = 23;
      const cos = Math.cos(enemy.aimAngle);
      const sin = Math.sin(enemy.aimAngle);
      const px = -sin * halfW;
      const py = cos * halfW;

      const drawRect = (len: number, alpha: number, strokeOnly: boolean): void => {
        const x1 = x + px;
        const y1 = y + py;
        const x2 = x + cos * len + px;
        const y2 = y + sin * len + py;
        const x3 = x + cos * len - px;
        const y3 = y + sin * len - py;
        const x4 = x - px;
        const y4 = y - py;

        if (strokeOnly) {
          g.lineStyle(2, color, alpha);
          g.beginPath();
          g.moveTo(x1, y1);
          g.lineTo(x2, y2);
          g.lineTo(x3, y3);
          g.lineTo(x4, y4);
          g.closePath();
          g.strokePath();
        } else {
          g.fillStyle(color, alpha);
          g.beginPath();
          g.moveTo(x1, y1);
          g.lineTo(x2, y2);
          g.lineTo(x3, y3);
          g.lineTo(x4, y4);
          g.closePath();
          g.fillPath();
        }
      };

      drawRect(length, 0.2, false);
      drawRect(length * progress, 0.45, false);
      drawRect(length, 0.9, true);
    } else {
      // Cone de machadinha âmbar (alcance 86px, abertura 96°)
      const radius = 86;
      const halfArc = Phaser.Math.DegToRad(48);
      const startAngle = enemy.aimAngle - halfArc;
      const endAngle = enemy.aimAngle + halfArc;

      g.fillStyle(color, 0.16);
      g.slice(x, y, radius, startAngle, endAngle, false);
      g.fillPath();

      g.fillStyle(color, 0.42);
      g.slice(x, y, radius * progress, startAngle, endAngle, false);
      g.fillPath();

      g.lineStyle(2, color, 0.92);
      g.slice(x, y, radius, startAngle, endAngle, false);
      g.strokePath();
    }
  }

  private checkEnemyHitOnPlayer(enemy: EnemyEntity): void {
    const isStalker = enemy.def.id === 'ruin-stalker';
    const hitRange = isStalker ? 46 : 86;
    const dist = Phaser.Math.Distance.Between(
      enemy.bodyObj.x,
      enemy.bodyObj.y,
      this.playerBody.x,
      this.playerBody.y
    );

    if (dist > hitRange) return;

    if (!isStalker) {
      const angleToPlayer = Phaser.Math.Angle.Between(
        enemy.bodyObj.x,
        enemy.bodyObj.y,
        this.playerBody.x,
        this.playerBody.y
      );
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToPlayer - enemy.aimAngle));
      if (diff > Phaser.Math.DegToRad(56)) return;
    }

    enemy.attackHasHit = true;

    // Esquiva com i-frames atravessa qualquer ataque (inclusive carmesim!)
    if (this.isPlayerInvulnerable()) {
      this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 36, 'ESQUIVA!', '#7dd3fc', 14);
      return;
    }

    const isParryActive = this.parryWindowTimerMs > 0;
    const isUnblockable = enemy.isCrimsonAttack;

    // PARRY PERFEITO (apenas em ataques âmbar)
    if (isParryActive && !isUnblockable) {
      this.executePerfectParry(enemy);
      return;
    }

    const isBlocking = this.isGuardHeld && !isUnblockable && this.playerState === 'idle';
    const isGuardBroken = this.playerState === 'guard_break';

    const result = calculateDamage({
      attackerAtk: enemy.def.atk,
      motionValue: isUnblockable ? 1.05 : 1.0,
      basePoiseDamage: isUnblockable ? 35 : 22,
      targetDef: this.playerStats.def,
      targetCurrentPoise: this.playerPoise,
      isBlocking,
      isParried: false,
      isGuardBroken,
      isUnblockable,
    });

    // Drena Stamina se bloqueou normalmente
    if (result.isBlocked) {
      const staminaCost = computeBlockStaminaCost(enemy.def.atk, DEFAULT_PLAYER_ATTRIBUTES.res);
      this.spendStamina(staminaCost);
      if (this.playerStamina <= 0) {
        this.isGuardHeld = false;
        this.playerState = 'guard_break';
        this.playerStateTimerMs = GUARD_BREAK_DURATION_MS;
        this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 44, 'GUARD BREAK!', '#ef4444', 15);
      }
    }

    this.playerHp = Math.max(0, this.playerHp - result.finalDamage);
    this.comboCount = 0;

    const textColor = result.isBlocked ? '#93c5fd' : '#f87171';
    const textLabel = result.isBlocked ? `${result.finalDamage} (BLOQ)` : `-${result.finalDamage}`;
    this.spawnFloatingText(
      this.playerBody.x,
      this.playerBody.y - 30,
      textLabel,
      textColor,
      result.isBlocked ? 15 : 20
    );

    this.cameras.main.shake(result.isBlocked ? 90 : 180, result.isBlocked ? 0.004 : 0.0095);

    if (this.playerHp <= 0) {
      this.handlePlayerDeath();
    }
  }

  private executePerfectParry(enemy: EnemyEntity): void {
    this.parriesLanded += 1;
    this.parryWindowTimerMs = 0;
    this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + SP_GAIN_PERFECT_PARRY);

    // Quebra a postura do inimigo e aplica EXPOSTO (2.2x por 1.8s)
    enemy.poise = 0;
    enemy.aiState = 'exposed';
    enemy.exposedTimerMs = EXPOSED_DURATION_MS;
    enemy.staggerTimerMs = 0;
    enemy.telegraphGfx.clear();
    this.hideEnemyTelegraphSprite(enemy);
    const eBody = enemy.bodyObj.body as Phaser.Physics.Arcade.Body;
    eBody.setVelocity(0, 0);

    // Hitstop 110ms + Screen Shake + Faíscas Douradas
    this.hitstopTimerMs = HITSTOP_PARRY_MS;
    this.cameras.main.shake(170, 0.009);

    const midX = (this.playerBody.x + enemy.bodyObj.x) / 2;
    const midY = (this.playerBody.y + enemy.bodyObj.y) / 2;
    this.spawnParrySparkVfx(midX, midY);

    this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 44, 'PARRY! +15 SP', '#fef08a', 17);
    eventBus.emit('combat:parry-flash', {
      spGained: SP_GAIN_PERFECT_PARRY,
      targetName: enemy.def.name,
    });
  }

  private handlePlayerDeath(): void {
    this.playerState = 'dead';
    this.combatEnded = true;
    this.playerVisual.setVisible(false);
    this.playerAuraGfx.clear();
    this.spawnPolygonalShatter(this.playerBody.x, this.playerBody.y, 0x38bdf8);

    this.emitHudState();
    eventBus.emit('combat:outcome', {
      outcome: 'defeat',
      elapsedMs: this.combatElapsedMs,
      parriesLanded: this.parriesLanded,
      maxCombo: this.maxCombo,
      enemiesDefeated: this.enemiesDefeated,
    });
  }

  private checkCombatOutcome(): void {
    if (this.combatEnded) return;
    const alive = this.enemies.filter((e) => e.aiState !== 'dead').length;
    if (alive === 0) {
      this.combatEnded = true;
      this.emitHudState();
      eventBus.emit('combat:outcome', {
        outcome: 'victory',
        elapsedMs: this.combatElapsedMs,
        parriesLanded: this.parriesLanded,
        maxCombo: this.maxCombo,
        enemiesDefeated: this.enemiesDefeated,
      });
    }
  }

  private drawPlayerAura(): void {
    const g = this.playerAuraGfx;
    g.clear();
    if (this.playerState === 'dead') return;

    const x = this.playerBody.x;
    const y = this.playerBody.y;

    // Indicador de janela de Parry Perfeito (140ms)
    if (this.parryWindowTimerMs > 0) {
      g.lineStyle(3, 0xfef08a, 0.95);
      g.strokeCircle(x, y, 28);
      g.lineStyle(2, 0x38bdf8, 0.7);
      g.strokeCircle(x, y, 33);
    } else if (this.isGuardHeld && this.playerState === 'idle') {
      // Arco frontal de Bloqueio
      g.lineStyle(3, 0x38bdf8, 0.8);
      g.beginPath();
      g.arc(x, y, 26, this.playerAimAngle - 1.15, this.playerAimAngle + 1.15, false);
      g.strokePath();
    } else if (
      (this.playerState === 'skill_startup' || this.playerState === 'skill_active') &&
      this.currentAttack
    ) {
      // Aura luminosa de Sword Skill
      g.fillStyle(this.currentAttack.auraColor, 0.22);
      g.fillCircle(x, y, 30);
      g.lineStyle(2.5, this.currentAttack.auraColor, 0.95);
      g.strokeCircle(x, y, 30);
    } else if (this.playerState === 'post_motion_lock') {
      // Trava vulnerável pós-skill
      g.lineStyle(2, 0xfacc15, 0.6);
      g.strokeCircle(x, y, 24);
    } else if (this.playerState === 'guard_break') {
      g.lineStyle(2.5, 0xef4444, 0.9);
      g.strokeCircle(x, y, 27);
    }
  }

  private drawEnemyBars(enemy: EnemyEntity): void {
    const g = enemy.barGfx;
    g.clear();
    if (enemy.aiState === 'dead') return;

    const x = enemy.bodyObj.x;
    const y = enemy.bodyObj.y - 34;
    const w = 48;

    // Fundo HP
    g.fillStyle(0x020617, 0.85);
    g.fillRect(x - w / 2 - 1, y - 1, w + 2, 7);
    const hpRatio = Phaser.Math.Clamp(enemy.hp / enemy.maxHp, 0, 1);
    const hpColor = hpRatio > 0.5 ? 0x22c55e : hpRatio >= 0.25 ? 0xeab308 : 0xef4444;
    g.fillStyle(hpColor, 1);
    g.fillRect(x - w / 2, y, w * hpRatio, 5);

    // Barra de Postura (Poise)
    g.fillStyle(0x020617, 0.85);
    g.fillRect(x - w / 2 - 1, y + 7, w + 2, 4);
    const poiseRatio = Phaser.Math.Clamp(enemy.poise / enemy.maxPoise, 0, 1);
    g.fillStyle(enemy.exposedTimerMs > 0 ? 0x22d3ee : 0xf59e0b, 1);
    g.fillRect(x - w / 2, y + 8, w * poiseRatio, 2);

    enemy.statusLabel.setPosition(x, y - 14);
  }

  private syncVisuals(): void {
    this.playerVisual.setPosition(this.playerBody.x, this.playerBody.y);
    if (this.playerUsesSprite) {
      const sp = this.playerVisual as Phaser.GameObjects.Sprite;
      sp.setFlipX(Math.cos(this.playerAimAngle) < 0);
      sp.setAlpha(this.isPlayerInvulnerable() ? 0.55 : 1);
    } else {
      this.playerVisual.setAlpha(this.isPlayerInvulnerable() ? 0.55 : 1);
      if (this.playerFallbackSword) {
        const swingOffset =
          this.playerState === 'attack_active' || this.playerState === 'skill_active' ? 1.15 : -0.35;
        this.playerFallbackSword.setRotation(this.playerAimAngle + swingOffset);
      }
    }

    for (const enemy of this.enemies) {
      if (enemy.aiState === 'dead') continue;
      enemy.visual.setPosition(enemy.bodyObj.x, enemy.bodyObj.y);
      if (enemy.usesSprite) {
        const sp = enemy.visual as Phaser.GameObjects.Sprite;
        sp.setFlipX(Math.cos(enemy.aimAngle) < 0);
      }
    }
  }

  private playPlayerSpriteAnim(assetId: string, loopOnly: boolean): void {
    if (!this.playerUsesSprite) return;
    if (!this.textures.exists(assetId)) return;
    const sp = this.playerVisual as Phaser.GameObjects.Sprite;
    const animKey = `${assetId}:loop`;
    if (this.anims.exists(animKey)) {
      if (!loopOnly || sp.anims.currentAnim?.key !== animKey) {
        sp.play(animKey, true);
      }
    }
  }

  // --- VFX Anime ---
  private spawnSlashVfx(
    x: number,
    y: number,
    angle: number,
    range: number,
    color: number,
    emphasized: boolean
  ): void {
    if (this.textures.exists('vfx-sword-slash-cyan')) {
      const fx = this.add
        .sprite(x + Math.cos(angle) * 28, y + Math.sin(angle) * 28, 'vfx-sword-slash-cyan')
        .setDepth(13)
        .setRotation(angle)
        .setScale(emphasized ? 1.55 : 1.15)
        .setTint(color);
      if (this.anims.exists('vfx-sword-slash-cyan:loop')) {
        fx.play('vfx-sword-slash-cyan:loop');
      }
      this.tweens.add({
        targets: fx,
        alpha: 0,
        duration: 180,
        onComplete: () => fx.destroy(),
      });
      return;
    }

    // Fallback vetorial luminoso nítido estilo anime
    const g = this.add.graphics().setDepth(13);
    const halfArc = emphasized ? 1.3 : 1.0;
    g.lineStyle(emphasized ? 10 : 6, color, 0.95);
    g.beginPath();
    g.arc(x, y, range * 0.78, angle - halfArc, angle + halfArc, false);
    g.strokePath();

    g.lineStyle(emphasized ? 4 : 2.5, 0xffffff, 0.95);
    g.beginPath();
    g.arc(x, y, range * 0.84, angle - halfArc * 0.85, angle + halfArc * 0.85, false);
    g.strokePath();

    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: emphasized ? 210 : 140,
      onComplete: () => g.destroy(),
    });
  }

  private spawnSkillActivationRing(x: number, y: number, color: number): void {
    const ring = this.add.circle(x, y, 14, color, 0.12).setStrokeStyle(3, color, 1).setDepth(14);
    this.tweens.add({
      targets: ring,
      scale: 3.1,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  private spawnSonicLeapExplosion(x: number, y: number): void {
    const outer = this.add.circle(x, y, 22, 0xfacc15, 0.25).setStrokeStyle(4, 0x22d3ee, 1).setDepth(14);
    const inner = this.add.circle(x, y, 16, 0xffffff, 0.65).setDepth(14);
    this.tweens.add({
      targets: outer,
      scale: 5.4,
      alpha: 0,
      duration: 260,
      ease: 'Expo.easeOut',
      onComplete: () => outer.destroy(),
    });
    this.tweens.add({
      targets: inner,
      scale: 3.2,
      alpha: 0,
      duration: 190,
      onComplete: () => inner.destroy(),
    });
  }

  private spawnParrySparkVfx(x: number, y: number): void {
    if (this.textures.exists('vfx-parry-spark')) {
      const fx = this.add.sprite(x, y, 'vfx-parry-spark').setDepth(16).setScale(1.6);
      if (this.anims.exists('vfx-parry-spark:loop')) {
        fx.play('vfx-parry-spark:loop');
      }
      this.time.delayedCall(260, () => fx.destroy());
    }

    // Explosão estrelada complementar
    const flash = this.add.circle(x, y, 12, 0xfef08a, 0.95).setDepth(16);
    this.tweens.add({
      targets: flash,
      scale: 4.2,
      alpha: 0,
      duration: 220,
      onComplete: () => flash.destroy(),
    });

    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.2;
      const spark = this.add.rectangle(x, y, 14, 3, i % 2 === 0 ? 0xfef08a : 0xffffff).setDepth(16);
      spark.setRotation(a);
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(a) * (46 + Math.random() * 34),
        y: y + Math.sin(a) * (46 + Math.random() * 34),
        alpha: 0,
        scaleX: 0.2,
        duration: 240,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy(),
      });
    }
  }

  private spawnAfterimage(x: number, y: number, color: number): void {
    const ghost = this.add.circle(x, y, 16, color, 0.42).setDepth(8);
    this.tweens.add({
      targets: ghost,
      alpha: 0,
      scale: 0.65,
      duration: 200,
      onComplete: () => ghost.destroy(),
    });
  }

  private spawnPolygonalShatter(x: number, y: number, primaryColor: number): void {
    const shardCount = 18;
    for (let i = 0; i < shardCount; i++) {
      const angle = (Math.PI * 2 * i) / shardCount + (Math.random() - 0.5) * 0.4;
      const dist = 42 + Math.random() * 78;
      const size = 6 + Math.random() * 9;
      const color = i % 3 === 0 ? 0xf8fafc : primaryColor;
      const shard = this.add
        .triangle(x, y, 0, -size, size * 0.85, size, -size * 0.85, size, color, 0.92)
        .setDepth(16);

      this.tweens.add({
        targets: shard,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist - 18,
        angle: (Math.random() - 0.5) * 540,
        scale: 0.15,
        alpha: 0,
        duration: 460 + Math.random() * 240,
        ease: 'Cubic.easeOut',
        onComplete: () => shard.destroy(),
      });
    }
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    fontSize: number
  ): void {
    const jitterX = (Math.random() - 0.5) * 20;
    const txt = this.add
      .text(x + jitterX, y, text, {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color,
        stroke: '#020617',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.tweens.add({
      targets: txt,
      y: y - 34,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.easeOut',
      onComplete: () => txt.destroy(),
    });
  }

  private emitHudState(): void {
    const enemiesRemaining = this.enemies.filter((e) => e.aiState !== 'dead').length;

    eventBus.emit('combat:hud-update', {
      hp: this.playerHp,
      maxHp: this.playerStats.maxHp,
      stamina: this.playerStamina,
      maxStamina: this.playerStats.maxStamina,
      sp: this.playerSp,
      maxSp: this.playerStats.maxSp,
      poise: this.playerPoise,
      maxPoise: this.playerStats.maxPoise,
      comboCount: this.comboCount,
      enemiesRemaining,
      totalEnemies: this.totalEnemies,
      isGuardBroken: this.playerState === 'guard_break',
      isPostMotionLock: this.playerState === 'post_motion_lock',
      isBlocking: this.isGuardHeld && this.playerState === 'idle',
    });

    const skillsPayload: SkillSlotHudState[] = SWORD_SKILLS.map((skill) => ({
      id: skill.id,
      key: skill.key,
      name: skill.name,
      spCost: skill.spCost,
      cooldownMs: this.skillCooldowns[skill.id] ?? 0,
      maxCooldownMs: skill.cooldownMs,
      auraColor: skill.auraHex,
      canAfford: this.playerSp >= skill.spCost,
    }));

    eventBus.emit('combat:skill-cooldown', { skills: skillsPayload });
  }
}
