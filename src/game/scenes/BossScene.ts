import Phaser from 'phaser';
import bossesJson from '@/data/bosses.json';
import enemiesJson from '@/data/enemies.json';
import type { DerivedStats } from '@/types/combat';
import type { BossDefinition, EnemyDefinition } from '@/types/entities';
import {
  BLOCK_DAMAGE_MULTIPLIER,
  DEFAULT_PLAYER_ATTRIBUTES,
  DODGE_COOLDOWN_MS,
  DODGE_DISTANCE_PX,
  DODGE_DURATION_MS,
  DODGE_IFRAME_START_MS,
  DODGE_IFRAMES_MS,
  EXPOSED_DURATION_MS,
  EXPOSED_MULTIPLIER,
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
  STAGGER_BOSS_DURATION_MS,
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
import { playerBuildStore } from '@/game/systems/PlayerBuildStore';
import { gameSession } from '@/game/systems/GameSession';
import type { AggregatedSkillBonuses } from '@/game/systems/SkillTreeEngine';
import { CombatHud } from '@/game/ui/CombatHud';
import { BossHud, type BossHudStatePayload } from '@/game/ui/BossHud';
import { skillTreeOverlay } from '@/game/ui/SkillTreeOverlay';
import { rpgMenuOverlay } from '@/game/ui/RpgMenuOverlay';

interface BossesDataFile {
  schemaVersion: number;
  bosses: BossDefinition[];
}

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
  hitTargetIds: Set<string>;
  isAoeBurst?: boolean;
  extraArmorPen?: number;
  extraCritRate?: number;
  extraDamageBonus?: number;
}

interface SwordSkillConfig {
  id: string;
  key: string;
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
  extraArmorPen?: number;
  extraCritRate?: number;
}

const SWORD_SKILL_CATALOG: readonly Omit<SwordSkillConfig, 'key'>[] = [
  {
    id: 'skill-slant',
    name: 'Slant',
    spCost: 16,
    cooldownMs: 4000,
    auraHex: '#38bdf8',
    auraNum: 0x38bdf8,
    motionValue: 1.85,
    poiseDamage: 42,
    startupMs: 120,
    activeMs: 110,
    postMotionLockMs: 260,
    range: 112,
    arcHalfRad: Phaser.Math.DegToRad(72),
    dashSpeed: 280,
    isAoeBurst: false,
  },
  {
    id: 'skill-sonic-leap',
    name: 'Sonic Leap',
    spCost: 26,
    cooldownMs: 7000,
    auraHex: '#facc15',
    auraNum: 0xfacc15,
    motionValue: 2.35,
    poiseDamage: 65,
    startupMs: 145,
    activeMs: 210,
    postMotionLockMs: 320,
    range: 124,
    arcHalfRad: Math.PI,
    dashSpeed: 760,
    isAoeBurst: true,
  },
  {
    id: 'skill-vorpal-strike',
    name: 'Vorpal Strike',
    spCost: 32,
    cooldownMs: 9000,
    auraHex: '#ef4444',
    auraNum: 0xef4444,
    motionValue: 2.9,
    poiseDamage: 85,
    startupMs: 160,
    activeMs: 170,
    postMotionLockMs: 420,
    range: 170,
    arcHalfRad: Phaser.Math.DegToRad(54),
    dashSpeed: 880,
    isAoeBurst: false,
    extraArmorPen: 0.3,
  },
  {
    id: 'skill-starburst-tempest',
    name: 'Starburst Tempest',
    spCost: 65,
    cooldownMs: 22000,
    auraHex: '#22d3ee',
    auraNum: 0x22d3ee,
    motionValue: 5.4,
    poiseDamage: 120,
    startupMs: 150,
    activeMs: 260,
    postMotionLockMs: 450,
    range: 145,
    arcHalfRad: Math.PI,
    dashSpeed: 640,
    isAoeBurst: true,
  },
  {
    id: 'skill-horizontal-square',
    name: 'Horizontal Sq.',
    spCost: 28,
    cooldownMs: 8000,
    auraHex: '#facc15',
    auraNum: 0xfacc15,
    motionValue: 2.88,
    poiseDamage: 60,
    startupMs: 130,
    activeMs: 160,
    postMotionLockMs: 340,
    range: 120,
    arcHalfRad: Phaser.Math.DegToRad(95),
    dashSpeed: 320,
    isAoeBurst: false,
  },
  {
    id: 'skill-whirlwind-arc',
    name: 'Arco Ciclone',
    spCost: 26,
    cooldownMs: 7500,
    auraHex: '#facc15',
    auraNum: 0xfacc15,
    motionValue: 2.1,
    poiseDamage: 55,
    startupMs: 125,
    activeMs: 150,
    postMotionLockMs: 330,
    range: 126,
    arcHalfRad: Math.PI,
    dashSpeed: 200,
    isAoeBurst: true,
  },
  {
    id: 'skill-linear-thrust',
    name: 'Linear',
    spCost: 15,
    cooldownMs: 3500,
    auraHex: '#38bdf8',
    auraNum: 0x38bdf8,
    motionValue: 1.75,
    poiseDamage: 32,
    startupMs: 95,
    activeMs: 110,
    postMotionLockMs: 250,
    range: 135,
    arcHalfRad: Phaser.Math.DegToRad(45),
    dashSpeed: 620,
    isAoeBurst: false,
    extraCritRate: 0.25,
  },
  {
    id: 'skill-avalanche',
    name: 'Avalanche',
    spCost: 30,
    cooldownMs: 9000,
    auraHex: '#ef4444',
    auraNum: 0xef4444,
    motionValue: 2.6,
    poiseDamage: 110,
    startupMs: 190,
    activeMs: 140,
    postMotionLockMs: 440,
    range: 128,
    arcHalfRad: Phaser.Math.DegToRad(80),
    dashSpeed: 320,
    isAoeBurst: false,
  },
  {
    id: 'skill-crimson-cleaver',
    name: 'Crimson Cleaver',
    spCost: 36,
    cooldownMs: 11000,
    auraHex: '#ef4444',
    auraNum: 0xef4444,
    motionValue: 3.1,
    poiseDamage: 100,
    startupMs: 195,
    activeMs: 150,
    postMotionLockMs: 450,
    range: 132,
    arcHalfRad: Phaser.Math.DegToRad(110),
    dashSpeed: 290,
    isAoeBurst: false,
  },
  {
    id: 'weapon-bulwark-bash',
    name: 'Bulwark Bash',
    spCost: 18,
    cooldownMs: 7000,
    auraHex: '#38bdf8',
    auraNum: 0x38bdf8,
    motionValue: 1.3,
    poiseDamage: 75,
    startupMs: 110,
    activeMs: 130,
    postMotionLockMs: 260,
    range: 96,
    arcHalfRad: Phaser.Math.DegToRad(72),
    dashSpeed: 460,
    isAoeBurst: false,
  },
];

const SKILL_SLOT_KEYS = ['Q', 'E', 'R', 'F'] as const;

interface ArenaPillar {
  id: number;
  x: number;
  y: number;
  hp: number;
  destroyed: boolean;
  collider: Phaser.Physics.Arcade.Image;
  visual: Phaser.GameObjects.Image | Phaser.GameObjects.Container;
  crackGfx: Phaser.GameObjects.Graphics;
}

type BossPatternId =
  | 'axe-slash'
  | 'shield-charge'
  | 'defensive-stance'
  | 'cobalt-shockwave'
  | 'nodachi-double-combo'
  | 'crimson-leap-slam'
  | 'crimson-whirlwind-360';

type BossAiState =
  | 'intro'
  | 'chase'
  | 'telegraph'
  | 'attack'
  | 'defensive_stance'
  | 'recover'
  | 'staggered'
  | 'exposed'
  | 'phase_transition'
  | 'dead';

interface BossEntity {
  def: BossDefinition;
  bodyObj: Phaser.Physics.Arcade.Image;
  visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  usesSprite: boolean;
  auraGfx: Phaser.GameObjects.Graphics;
  telegraphGfx: Phaser.GameObjects.Graphics;
  telegraphSprite: Phaser.GameObjects.Image | null;
  statusLabel: Phaser.GameObjects.Text;
  hp: number;
  maxHp: number;
  barHpValue: number;
  poise: number;
  maxPoise: number;
  currentPhase: 1 | 2 | 3;
  aiState: BossAiState;
  stateTimerMs: number;
  attackCooldownMs: number;
  activePattern: BossPatternId;
  patternStep: number;
  isCrimsonAttack: boolean;
  telegraphDurationMs: number;
  aimAngle: number;
  targetX: number;
  targetY: number;
  attackHasHit: boolean;
  exposedTimerMs: number;
  staggerTimerMs: number;
  timeSinceHitMs: number;
  bleedStacks: number;
  bleedDurationMs: number;
  bleedTickAccMs: number;
  invulnerable: boolean;
  summonedSentinels: boolean;
  patternCounter: number;
}

interface ShockwaveProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  lifeMs: number;
  damageAtk: number;
  visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Graphics;
  alive: boolean;
}

type MinionAiState = 'chase' | 'telegraph' | 'attack' | 'recover' | 'staggered' | 'exposed' | 'dead';

interface MinionEntity {
  uid: number;
  def: EnemyDefinition;
  bodyObj: Phaser.Physics.Arcade.Image;
  visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  usesSprite: boolean;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  aiState: MinionAiState;
  stateTimerMs: number;
  attackCooldownMs: number;
  aimAngle: number;
  telegraphDurationMs: number;
  attackHasHit: boolean;
  exposedTimerMs: number;
  staggerTimerMs: number;
  timeSinceHitMs: number;
  telegraphGfx: Phaser.GameObjects.Graphics;
  barGfx: Phaser.GameObjects.Graphics;
}

const ARENA_WIDTH = 1280;
const ARENA_HEIGHT = 720;
const WALL_THICKNESS = 48;

const BOSS_BASE_DEF = 48;
const BOSS_BASE_POISE = 210;
const BOSS_BASE_SPEED = 118;
const BOSS_PHASE_ATK: Record<1 | 2 | 3, number> = {
  1: 148,
  2: 162,
  3: 178,
};

export class BossScene extends Phaser.Scene {
  private combatHud: CombatHud | null = null;
  private bossHud: BossHud | null = null;
  private unsubBuild: (() => void) | null = null;
  private unsubAction: (() => void) | null = null;

  // Arena
  private wallsGroup!: Phaser.Physics.Arcade.StaticGroup;
  private pillars: ArenaPillar[] = [];
  private pillarsBrokenCount = 0;
  private portalVisual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container | null = null;
  private portalGlow: Phaser.GameObjects.Arc | null = null;

  // Jogador
  private skillBonuses!: AggregatedSkillBonuses;
  private equippedSkills: SwordSkillConfig[] = [];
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
  private evasiveFocusTimerMs = 0;
  private ironWillUsed = false;
  private ironWillInvulnTimerMs = 0;
  private lastSwordSkillId = '';

  private isGuardHeld = false;
  private parryWindowTimerMs = 0;

  private lightComboStep = 0;
  private lightComboResetTimerMs = 0;
  private currentAttack: ActivePlayerAttack | null = null;
  private skillCooldowns: Record<string, number> = {};

  // Chefe, Projéteis e Sentinelas
  private boss!: BossEntity;
  private projectiles: ShockwaveProjectile[] = [];
  private minions: MinionEntity[] = [];
  private nextMinionUid = 1;

  // Estatísticas e Controle de Fluxo
  private hitstopTimerMs = 0;
  private comboCount = 0;
  private comboDecayTimerMs = 0;
  private maxCombo = 0;
  private parriesLanded = 0;
  private combatElapsedMs = 0;
  private combatEnded = false;
  private hudEmitAccumulatorMs = 0;

  private unsubSession: (() => void) | null = null;
  private unsubConsumable: (() => void) | null = null;

  // Input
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
    r: Phaser.Input.Keyboard.Key;
    f: Phaser.Input.Keyboard.Key;
    t: Phaser.Input.Keyboard.Key;
    i: Phaser.Input.Keyboard.Key;
    h: Phaser.Input.Keyboard.Key;
    c: Phaser.Input.Keyboard.Key;
    v: Phaser.Input.Keyboard.Key;
    one: Phaser.Input.Keyboard.Key;
    two: Phaser.Input.Keyboard.Key;
    three: Phaser.Input.Keyboard.Key;
    four: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
  };
  private lastPointerWorld = new Phaser.Math.Vector2(940, ARENA_HEIGHT / 2);
  private pointerActive = false;

  constructor() {
    super({ key: 'BossScene' });
  }

  create(): void {
    skillTreeOverlay.ensureMounted();
    rpgMenuOverlay.ensureMounted();
    this.resetState();
    this.ensureDummyPhysicsTexture();
    this.buildBossChamber();
    this.createPlayer();
    this.createBoss();
    this.setupInput();
    this.setupHuds();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupScene();
    });

    // Dispara banner dramático de entrada do Chefe
    eventBus.emit('boss:entered', {
      bossId: this.boss.def.id,
      name: this.boss.def.name,
      title: this.boss.def.title,
      totalBars: this.boss.def.totalBars,
    });

    this.emitHudState();
    this.emitBossHudState();
  }

  private resetState(): void {
    this.recalculatePlayerStats(false);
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
    this.evasiveFocusTimerMs = 0;
    this.ironWillUsed = false;
    this.ironWillInvulnTimerMs = 0;
    this.lastSwordSkillId = '';
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;
    this.lightComboStep = 0;
    this.lightComboResetTimerMs = 0;
    this.currentAttack = null;
    this.skillCooldowns = {};
    for (const sk of this.equippedSkills) {
      this.skillCooldowns[sk.id] = 0;
    }

    this.pillars = [];
    this.pillarsBrokenCount = 0;
    this.projectiles = [];
    this.minions = [];
    this.nextMinionUid = 1;

    this.hitstopTimerMs = 0;
    this.comboCount = 0;
    this.comboDecayTimerMs = 0;
    this.maxCombo = 0;
    this.parriesLanded = 0;
    this.combatElapsedMs = 0;
    this.combatEnded = false;
    this.hudEmitAccumulatorMs = 0;
  }

  private recalculatePlayerStats(preserveCurrentResources: boolean): void {
    const prevStats = this.playerStats;
    this.skillBonuses = playerBuildStore.getBonuses();
    const eqBonuses = gameSession.getEquipmentBonuses();

    this.playerStats = computeDerivedStats(DEFAULT_PLAYER_ATTRIBUTES, {
      weaponBaseAtk: 24 + eqBonuses.atkBonus,
      armorTotalDef: 18 + eqBonuses.defBonus,
      equipHp: this.skillBonuses.maxHpFlat,
      equipStamina: this.skillBonuses.maxStaminaFlat,
      equipSp: this.skillBonuses.maxSpFlat,
      passiveCritBonus: this.skillBonuses.critRateBonus,
      passiveCritMultBonus: this.skillBonuses.critMultBonus,
      atkPercentBonus: this.skillBonuses.atkPercent,
      defPercentBonus: this.skillBonuses.defPercent,
      maxHpPercentBonus: this.skillBonuses.maxHpPercent,
      moveSpeedPercentBonus: this.skillBonuses.moveSpeedPercent,
    });

    if (preserveCurrentResources && prevStats) {
      const hpDelta = Math.max(0, this.playerStats.maxHp - prevStats.maxHp);
      const stamDelta = Math.max(0, this.playerStats.maxStamina - prevStats.maxStamina);
      const spDelta = Math.max(0, this.playerStats.maxSp - prevStats.maxSp);
      this.playerHp = Math.min(this.playerStats.maxHp, this.playerHp + hpDelta);
      this.playerStamina = Math.min(this.playerStats.maxStamina, this.playerStamina + stamDelta);
      this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spDelta);
    }

    this.refreshEquippedSkills();
  }

  private refreshEquippedSkills(): void {
    const unlockedActive = new Set(this.skillBonuses.unlockedActiveSkillIds);
    const chosen: SwordSkillConfig[] = [];

    for (const entry of SWORD_SKILL_CATALOG) {
      if (!unlockedActive.has(entry.id)) continue;
      const slotKey = SKILL_SLOT_KEYS[chosen.length];
      if (!slotKey) break;
      chosen.push({
        ...entry,
        key: slotKey,
      });
      if (this.skillCooldowns[entry.id] === undefined) {
        this.skillCooldowns[entry.id] = 0;
      }
    }

    if (chosen.length === 0) {
      const slant = SWORD_SKILL_CATALOG[0];
      if (slant) {
        chosen.push({ ...slant, key: 'Q' });
      }
    }

    this.equippedSkills = chosen;
  }

  private ensureDummyPhysicsTexture(): void {
    if (this.textures.exists('__boss_px')) return;
    const gfx = this.make.graphics({ x: 0, y: 0 });
    gfx.fillStyle(0xffffff, 1);
    gfx.fillRect(0, 0, 4, 4);
    gfx.generateTexture('__boss_px', 4, 4);
    gfx.destroy();
  }

  // --- Construção da Câmara Monumental do Chefe ---
  private buildBossChamber(): void {
    this.physics.world.setBounds(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Piso de pedra antiga
    if (this.textures.exists('tile-dungeon-stone')) {
      this.add
        .tileSprite(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, ARENA_WIDTH, ARENA_HEIGHT, 'tile-dungeon-stone')
        .setDepth(0);
      const vignette = this.add.graphics().setDepth(1);
      vignette.fillStyle(0x050914, 0.36);
      vignette.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    } else {
      const floor = this.add.graphics().setDepth(0);
      floor.fillStyle(0x0f172a, 1);
      floor.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      const tileSize = 64;
      for (let y = WALL_THICKNESS; y < ARENA_HEIGHT - WALL_THICKNESS; y += tileSize) {
        for (let x = WALL_THICKNESS; x < ARENA_WIDTH - WALL_THICKNESS; x += tileSize) {
          const alt = ((x / tileSize) + (y / tileSize)) % 2 === 0;
          floor.fillStyle(alt ? 0x1a2438 : 0x151e30, 1);
          floor.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
          floor.lineStyle(1, 0x334155, 0.4);
          floor.strokeRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
        }
      }
    }

    // Selo rúnico monumental de Cobalto no centro da câmara
    const seal = this.add.graphics().setDepth(2);
    seal.lineStyle(2.5, 0x38bdf8, 0.22);
    seal.strokeCircle(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 165);
    seal.lineStyle(1.5, 0x60a5fa, 0.16);
    seal.strokeCircle(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 215);
    seal.lineStyle(1, 0x38bdf8, 0.14);
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      seal.lineBetween(
        ARENA_WIDTH / 2 + Math.cos(a) * 165,
        ARENA_HEIGHT / 2 + Math.sin(a) * 165,
        ARENA_WIDTH / 2 + Math.cos(a) * 215,
        ARENA_HEIGHT / 2 + Math.sin(a) * 215
      );
    }

    // Paredes perimetrais
    this.wallsGroup = this.physics.add.staticGroup();
    const addWall = (x: number, y: number, w: number, h: number): void => {
      const collider = this.wallsGroup.create(x, y, '__boss_px') as Phaser.Physics.Arcade.Image;
      collider.setVisible(false);
      collider.setDisplaySize(w, h);
      collider.refreshBody();

      if (this.textures.exists('tile-dungeon-wall')) {
        this.add.tileSprite(x, y, w, h, 'tile-dungeon-wall').setDepth(4);
      } else {
        const g = this.add.graphics().setDepth(4);
        g.fillStyle(0x1e293b, 1);
        g.fillRect(x - w / 2, y - h / 2, w, h);
        g.fillStyle(0x2d3c54, 1);
        g.fillRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, Math.max(8, h - 12));
        g.lineStyle(2, 0x38bdf8, 0.28);
        g.strokeRect(x - w / 2, y - h / 2, w, h);
      }
    };

    addWall(ARENA_WIDTH / 2, WALL_THICKNESS / 2, ARENA_WIDTH, WALL_THICKNESS);
    addWall(ARENA_WIDTH / 2, ARENA_HEIGHT - WALL_THICKNESS / 2, ARENA_WIDTH, WALL_THICKNESS);
    addWall(WALL_THICKNESS / 2, ARENA_HEIGHT / 2, WALL_THICKNESS, ARENA_HEIGHT);
    addWall(ARENA_WIDTH - WALL_THICKNESS / 2, ARENA_HEIGHT / 2, WALL_THICKNESS, ARENA_HEIGHT);

    // Portal de Ascensão ao fundo (topo central) — acende ao derrotar Varkul!
    this.createAscensionPortal(ARENA_WIDTH / 2, 86);

    // 4 Pilares antigos destrutíveis
    const pillarCoords: ReadonlyArray<readonly [number, number]> = [
      [310, 225],
      [970, 225],
      [310, 495],
      [970, 495],
    ];
    pillarCoords.forEach(([px, py], index) => {
      this.createDestructiblePillar(index + 1, px, py);
    });

    // Tochas monumentais ao redor da câmara
    const torchPositions: ReadonlyArray<readonly [number, number]> = [
      [88, 92],
      [ARENA_WIDTH - 88, 92],
      [88, ARENA_HEIGHT / 2],
      [ARENA_WIDTH - 88, ARENA_HEIGHT / 2],
      [88, ARENA_HEIGHT - 92],
      [ARENA_WIDTH - 88, ARENA_HEIGHT - 92],
    ];
    for (const [tx, ty] of torchPositions) {
      const glow = this.add.circle(tx, ty, 42, 0x38bdf8, 0.12).setDepth(2);
      this.add.circle(tx, ty, 6, 0xfbbf24, 0.92).setDepth(5);
      this.tweens.add({
        targets: glow,
        alpha: { from: 0.08, to: 0.2 },
        scale: { from: 0.9, to: 1.12 },
        duration: 820 + Math.random() * 280,
        yoyo: true,
        repeat: -1,
      });
    }
  }

  private createAscensionPortal(x: number, y: number): void {
    this.portalGlow = this.add.circle(x, y, 56, 0x38bdf8, 0.06).setDepth(5);

    if (this.textures.exists('prop-boss-portal')) {
      const sp = this.add.sprite(x, y, 'prop-boss-portal').setDepth(6);
      sp.setScale(0.95);
      sp.setTint(0x475569);
      sp.setAlpha(0.7);
      this.portalVisual = sp;
    } else {
      const c = this.add.container(x, y).setDepth(6);
      const arch = this.add.rectangle(0, 0, 96, 68, 0x0f172a, 0.95).setStrokeStyle(3, 0x475569, 0.9);
      const inner = this.add.ellipse(0, 2, 62, 46, 0x1e293b, 0.9).setStrokeStyle(2, 0x64748b, 0.7);
      const label = this.add
        .text(0, 0, 'PORTAL SELADO', {
          fontFamily: 'Segoe UI, system-ui, sans-serif',
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#94a3b8',
        })
        .setOrigin(0.5);
      c.add([arch, inner, label]);
      this.portalVisual = c;
    }
  }

  private igniteAscensionPortal(): void {
    if (this.portalGlow) {
      this.portalGlow.setFillStyle(0x22d3ee, 0.32);
      this.tweens.add({
        targets: this.portalGlow,
        scale: { from: 1.0, to: 1.55 },
        alpha: { from: 0.25, to: 0.55 },
        duration: 900,
        yoyo: true,
        repeat: -1,
      });
    }

    if (this.portalVisual instanceof Phaser.GameObjects.Sprite) {
      this.portalVisual.clearTint();
      this.portalVisual.setAlpha(1);
      if (this.anims.exists('prop-boss-portal:loop')) {
        this.portalVisual.play('prop-boss-portal:loop');
      }
    } else if (this.portalVisual instanceof Phaser.GameObjects.Container) {
      const [arch, inner, label] = this.portalVisual.list;
      if (arch instanceof Phaser.GameObjects.Rectangle) {
        arch.setStrokeStyle(3, 0x38bdf8, 1);
      }
      if (inner instanceof Phaser.GameObjects.Ellipse) {
        inner.setFillStyle(0x0ea5e9, 0.85);
        inner.setStrokeStyle(2.5, 0xfef08a, 1);
      }
      if (label instanceof Phaser.GameObjects.Text) {
        label.setText('ANDAR 2 ATIVO');
        label.setColor('#fef08a');
      }
    }
  }

  private createDestructiblePillar(id: number, x: number, y: number): void {
    const collider = this.wallsGroup.create(x, y, '__boss_px') as Phaser.Physics.Arcade.Image;
    collider.setVisible(false);
    collider.setDisplaySize(58, 58);
    collider.refreshBody();

    let visual: Phaser.GameObjects.Image | Phaser.GameObjects.Container;
    if (this.textures.exists('prop-arena-pillar')) {
      const img = this.add.image(x, y - 10, 'prop-arena-pillar').setDepth(8);
      img.setScale(1.0);
      visual = img;
    } else {
      const c = this.add.container(x, y).setDepth(8);
      const shadow = this.add.ellipse(4, 24, 66, 26, 0x020617, 0.62);
      const base = this.add.rectangle(0, 6, 56, 56, 0x334155).setStrokeStyle(2, 0x64748b);
      const cap = this.add.rectangle(0, -10, 48, 42, 0x475569).setStrokeStyle(2, 0x94a3b8);
      const rune = this.add.rectangle(0, -10, 14, 14, 0x38bdf8, 0.35).setAngle(45);
      c.add([shadow, base, cap, rune]);
      visual = c;
    }

    const crackGfx = this.add.graphics().setDepth(9);

    this.pillars.push({
      id,
      x,
      y,
      hp: 2,
      destroyed: false,
      collider,
      visual,
      crackGfx,
    });
  }

  private damagePillar(pillar: ArenaPillar, amount: number): void {
    if (pillar.destroyed) return;
    pillar.hp = Math.max(0, pillar.hp - amount);

    if (pillar.hp > 0) {
      // Rachadura visível no pilar
      pillar.crackGfx.clear();
      pillar.crackGfx.lineStyle(2.5, 0x020617, 0.9);
      pillar.crackGfx.lineBetween(pillar.x - 16, pillar.y - 20, pillar.x + 2, pillar.y - 2);
      pillar.crackGfx.lineBetween(pillar.x + 2, pillar.y - 2, pillar.x + 14, pillar.y + 12);
      pillar.crackGfx.lineBetween(pillar.x + 2, pillar.y - 2, pillar.x - 10, pillar.y + 16);
      if (pillar.visual instanceof Phaser.GameObjects.Image) {
        pillar.visual.setTint(0xcbd5e1);
      }
      this.spawnPolygonalShatter(pillar.x, pillar.y, 0x94a3b8, 8);
      this.spawnFloatingText(pillar.x, pillar.y - 36, 'PILAR RACHADO!', '#cbd5e1', 13);
    } else {
      // Pilar destruído em estilhaços de pedra
      pillar.destroyed = true;
      this.pillarsBrokenCount += 1;
      pillar.collider.disableBody(true, true);
      pillar.visual.setVisible(false);
      pillar.crackGfx.clear();

      // Escombros no chão
      const rubble = this.add.graphics().setDepth(3);
      rubble.fillStyle(0x334155, 0.8);
      rubble.fillCircle(pillar.x - 12, pillar.y + 6, 10);
      rubble.fillCircle(pillar.x + 14, pillar.y - 4, 8);
      rubble.fillCircle(pillar.x + 2, pillar.y + 12, 7);
      rubble.lineStyle(1, 0x64748b, 0.6);
      rubble.strokeCircle(pillar.x - 12, pillar.y + 6, 10);

      this.spawnPolygonalShatter(pillar.x, pillar.y, 0x94a3b8, 18);
      this.cameras.main.shake(170, 0.009);
      this.spawnFloatingText(pillar.x, pillar.y - 34, 'PILAR DESTRUÍDO!', '#facc15', 14);
    }
  }

  private damagePillarsInRadius(cx: number, cy: number, radius: number, amount: number): void {
    for (const pillar of this.pillars) {
      if (pillar.destroyed) continue;
      if (Phaser.Math.Distance.Between(cx, cy, pillar.x, pillar.y) <= radius + 30) {
        this.damagePillar(pillar, amount);
      }
    }
  }

  // --- Jogador ---
  private createPlayer(): void {
    const startX = 210;
    const startY = ARENA_HEIGHT / 2;

    this.playerBody = this.physics.add.image(startX, startY, '__boss_px');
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

  // --- Chefe Varkul ---
  private loadBossDefinition(): BossDefinition {
    const file = bossesJson as BossesDataFile;
    const found = file.bosses.find((b) => b.id === 'boss-cobalt-kobold-lord');
    if (found) return found;
    return {
      id: 'boss-cobalt-kobold-lord',
      name: 'Varkul',
      title: 'O Senhor Kobold de Cobalto',
      floor: 1,
      totalBars: 3,
      spriteAssetId: 'boss-cobalt-kobold-lord',
      lastAttackBonusItemId: 'equip-coat-of-midnight',
      phases: [
        { phaseIndex: 1, barColor: '#22c55e', hpBarValue: 600, attackPatterns: ['axe-slash', 'shield-charge', 'defensive-stance'], speedMultiplier: 1.0 },
        { phaseIndex: 2, barColor: '#eab308', hpBarValue: 600, attackPatterns: ['cobalt-shockwave', 'nodachi-double-combo'], speedMultiplier: 1.18 },
        { phaseIndex: 3, barColor: '#ef4444', hpBarValue: 600, attackPatterns: ['crimson-leap-slam', 'crimson-whirlwind-360'], speedMultiplier: 1.35 },
      ],
    };
  }

  private createBoss(): void {
    const def = this.loadBossDefinition();
    const barHpValue = def.phases[0]?.hpBarValue ?? 600;
    const totalHp = barHpValue * def.totalBars;
    const startX = 950;
    const startY = ARENA_HEIGHT / 2;

    const bodyObj = this.physics.add.image(startX, startY, '__boss_px');
    bodyObj.setVisible(false);
    const body = bodyObj.body as Phaser.Physics.Arcade.Body;
    body.setCircle(32, -30, -30);
    body.setCollideWorldBounds(true);

    this.physics.add.collider(bodyObj, this.wallsGroup);

    const auraGfx = this.add.graphics().setDepth(9);
    const telegraphGfx = this.add.graphics().setDepth(6);

    const { visual, usesSprite } = this.buildBossVisual(startX, startY, 1);

    const statusLabel = this.add
      .text(startX, startY - 76, '', {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fef08a',
        stroke: '#020617',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(17)
      .setVisible(false);

    this.boss = {
      def,
      bodyObj,
      visual,
      usesSprite,
      auraGfx,
      telegraphGfx,
      telegraphSprite: null,
      statusLabel,
      hp: totalHp,
      maxHp: totalHp,
      barHpValue,
      poise: BOSS_BASE_POISE,
      maxPoise: BOSS_BASE_POISE,
      currentPhase: 1,
      aiState: 'intro',
      stateTimerMs: 1200,
      attackCooldownMs: 900,
      activePattern: 'axe-slash',
      patternStep: 0,
      isCrimsonAttack: false,
      telegraphDurationMs: 600,
      aimAngle: Math.PI,
      targetX: startX,
      targetY: startY,
      attackHasHit: false,
      exposedTimerMs: 0,
      staggerTimerMs: 0,
      timeSinceHitMs: 0,
      bleedStacks: 0,
      bleedDurationMs: 0,
      bleedTickAccMs: 0,
      invulnerable: true,
      summonedSentinels: false,
      patternCounter: 0,
    };
  }

  private buildBossVisual(
    x: number,
    y: number,
    phase: 1 | 2 | 3
  ): { visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container; usesSprite: boolean } {
    const assetKey =
      phase === 1
        ? 'boss-cobalt-kobold-lord'
        : phase === 2
          ? 'boss-cobalt-kobold-phase2'
          : 'boss-cobalt-kobold-phase3';

    if (this.textures.exists(assetKey)) {
      const sp = this.add.sprite(x, y, assetKey).setDepth(11);
      sp.setScale(1.35);
      const loopKey = `${assetKey}:loop`;
      if (this.anims.exists(loopKey)) {
        sp.play(loopKey);
      }
      return { visual: sp, usesSprite: true };
    }

    // Fallback estilizado de alta legibilidade para Varkul em cada fase
    const c = this.add.container(x, y).setDepth(11);
    const primaryColor = phase === 1 ? 0x1d4ed8 : phase === 2 ? 0x0284c7 : 0x991b1b;
    const accentColor = phase === 1 ? 0x60a5fa : phase === 2 ? 0x38bdf8 : 0xef4444;

    const shadow = this.add.ellipse(0, 30, 68, 24, 0x020617, 0.68);
    const mantle = this.add
      .polygon(0, 4, [-32, 24, -24, -24, 0, -34, 24, -24, 32, 24], primaryColor)
      .setStrokeStyle(3, accentColor, 0.95);
    const chest = this.add.circle(0, -2, 24, 0x1e293b).setStrokeStyle(2.5, accentColor);
    const head = this.add.polygon(0, -24, [-14, 6, -10, -14, 0, -20, 10, -14, 14, 6], 0x334155).setStrokeStyle(2, accentColor);
    const eyes = this.add.rectangle(-4, -24, 14, 4, phase === 3 ? 0xff1e42 : 0xfacc15);

    c.add([shadow, mantle, chest, head, eyes]);

    if (phase === 1) {
      // Machado de Cobalto + Escudo Pesado
      const shield = this.add.rectangle(-28, 4, 16, 44, 0x1e40af).setStrokeStyle(2.5, 0x93c5fd);
      const axeHandle = this.add.rectangle(26, -4, 8, 48, 0x78350f);
      const axeBlade = this.add.polygon(34, -20, [-8, -12, 16, -6, 14, 14, -8, 10], 0x38bdf8).setStrokeStyle(2, 0xe0f2fe);
      c.add([shield, axeHandle, axeBlade]);
    } else if (phase === 2) {
      // Lâmina Curva de Cobalto (Nodachi)
      const nodachi = this.add.rectangle(28, -14, 64, 7, 0x38bdf8).setAngle(-28).setStrokeStyle(2, 0xe0f2fe);
      c.add([nodachi]);
    } else {
      // Fúria Carmesim: Nodachi envolta em chamas carmesim
      const nodachi = this.add.rectangle(30, -14, 70, 9, 0xef4444).setAngle(-28).setStrokeStyle(2, 0xfef08a);
      const crest = this.add.circle(0, -2, 34, 0xef4444, 0.16).setStrokeStyle(2, 0xef4444, 0.7);
      c.add([crest, nodachi]);
    }

    return { visual: c, usesSprite: false };
  }

  private swapBossVisualForPhase(phase: 1 | 2 | 3): void {
    const x = this.boss.bodyObj.x;
    const y = this.boss.bodyObj.y;
    this.boss.visual.destroy();
    const rebuilt = this.buildBossVisual(x, y, phase);
    this.boss.visual = rebuilt.visual;
    this.boss.usesSprite = rebuilt.usesSprite;
  }

  // --- Input & HUD ---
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
      r: kb.addKey(Phaser.Input.Keyboard.KeyCodes.R),
      f: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      t: kb.addKey(Phaser.Input.Keyboard.KeyCodes.T),
      i: kb.addKey(Phaser.Input.Keyboard.KeyCodes.I),
      h: kb.addKey(Phaser.Input.Keyboard.KeyCodes.H),
      c: kb.addKey(Phaser.Input.Keyboard.KeyCodes.C),
      v: kb.addKey(Phaser.Input.Keyboard.KeyCodes.V),
      one: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      two: kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      three: kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE),
      four: kb.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      shift: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
    };

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.lastPointerWorld.set(pointer.worldX, pointer.worldY);
      this.pointerActive = true;
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.combatEnded || skillTreeOverlay.isOpen() || rpgMenuOverlay.isOpen()) return;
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

  private setupHuds(): void {
    this.combatHud = new CombatHud();
    this.combatHud.mount();

    this.bossHud = new BossHud();
    this.bossHud.mount();
    this.bossHud.onAction((action) => {
      if (gameSession.isActiveSlotDead()) {
        this.scene.start('TitleScene');
        return;
      }
      if (action === 'retry') {
        this.scene.restart();
      } else if (action === 'valbanna') {
        this.returnToValbanna();
      } else if (action === 'title') {
        this.scene.start('TitleScene');
      }
    });

    this.unsubAction = eventBus.on('combat:action-request', ({ action }) => {
      if (gameSession.isActiveSlotDead() || action === 'title') {
        this.scene.start('TitleScene');
      } else if (action === 'restart') {
        this.scene.restart();
      }
    });

    this.unsubBuild = eventBus.on('build:changed', () => {
      this.recalculatePlayerStats(true);
      this.emitHudState();
    });

    this.unsubSession = eventBus.on('session:changed', () => {
      this.recalculatePlayerStats(true);
      this.emitHudState();
    });

    this.unsubConsumable = eventBus.on('combat:use-consumable', ({ itemId }) => {
      this.tryUseConsumable(itemId);
    });
  }

  private tryUseConsumable(itemId: string): void {
    if (this.combatEnded || this.playerState === 'dead') return;

    if (itemId === 'item-teleport-crystal') {
      // Zona Anti-Cristal fiel ao GDD — não consome o cristal e exibe aviso
      this.cameras.main.shake(160, 0.005);
      eventBus.emit('ui:notification', {
        message: 'ZONA ANTI-CRISTAL! TELEPORTE BLOQUEADO!',
        tone: 'danger',
      });
      return;
    }

    if (itemId === 'item-healing-crystal') {
      if (this.playerHp >= this.playerStats.maxHp) {
        eventBus.emit('ui:notification', { message: 'HP JÁ ESTÁ NO MÁXIMO', tone: 'info' });
        return;
      }
      const res = gameSession.consumeItem(itemId);
      if (!res.success) {
        eventBus.emit('ui:notification', { message: 'SEM CRISTAIS DE CURA NO INVENTÁRIO!', tone: 'warning' });
        return;
      }
      const healAmount = Math.ceil(this.playerStats.maxHp * 0.55);
      this.playerHp = Math.min(this.playerStats.maxHp, this.playerHp + healAmount);
      this.cameras.main.flash(220, 34, 197, 94);
      eventBus.emit('ui:notification', { message: `CRISTAL DE CURA USADO (+${healAmount} HP)`, tone: 'info' });
      this.emitHudState();
      return;
    }

    if (itemId === 'item-antidote-crystal') {
      const res = gameSession.consumeItem(itemId);
      if (!res.success) {
        eventBus.emit('ui:notification', { message: 'SEM CRISTAIS ANTÍDOTO NO INVENTÁRIO!', tone: 'warning' });
        return;
      }
      const healAmount = Math.ceil(this.playerStats.maxHp * 0.15);
      this.playerHp = Math.min(this.playerStats.maxHp, this.playerHp + healAmount);
      this.playerPoise = this.playerStats.maxPoise;
      if (this.playerState === 'guard_break') {
        this.playerState = 'idle';
        this.playerStateTimerMs = 0;
      }
      this.cameras.main.flash(200, 192, 132, 252);
      eventBus.emit('ui:notification', { message: `CRISTAL ANTÍDOTO: PURIFICADO (+${healAmount} HP)`, tone: 'info' });
      this.emitHudState();
    }
  }

  private returnToValbanna(): void {
    if (this.scene.manager.getScene('DungeonScene')) {
      this.scene.start('DungeonScene');
    } else if (this.scene.manager.getScene('TownScene')) {
      this.scene.start('TownScene');
    } else {
      this.scene.start('TitleScene');
    }
  }

  private cleanupScene(): void {
    if (this.unsubBuild) {
      this.unsubBuild();
      this.unsubBuild = null;
    }
    if (this.unsubSession) {
      this.unsubSession();
      this.unsubSession = null;
    }
    if (this.unsubConsumable) {
      this.unsubConsumable();
      this.unsubConsumable = null;
    }
    if (this.unsubAction) {
      this.unsubAction();
      this.unsubAction = null;
    }
    if (this.bossHud) {
      this.bossHud.destroy();
      this.bossHud = null;
    }
    if (this.combatHud) {
      this.combatHud.destroy();
      this.combatHud = null;
    }
  }

  // --- Loop Principal ---
  update(_time: number, rawDelta: number): void {
    const delta = Math.min(rawDelta, 50);

    if (skillTreeOverlay.isOpen() || rpgMenuOverlay.isOpen()) {
      this.pauseAllBodies();
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.t)) {
      eventBus.emit('ui:toggle-skill-tree', { open: true });
      this.pauseAllBodies();
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.i)) {
      eventBus.emit('ui:toggle-rpg-menu', { open: true });
      this.pauseAllBodies();
      return;
    }

    if (this.hitstopTimerMs > 0) {
      this.hitstopTimerMs = Math.max(0, this.hitstopTimerMs - delta);
      this.pauseAllBodies();
      return;
    }

    if (!this.combatEnded) {
      if (Phaser.Input.Keyboard.JustDown(this.keys.h)) {
        this.tryUseConsumable('item-healing-crystal');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.c)) {
        this.tryUseConsumable('item-antidote-crystal');
      } else if (Phaser.Input.Keyboard.JustDown(this.keys.v)) {
        this.tryUseConsumable('item-teleport-crystal');
      }
      this.combatElapsedMs += delta;
      this.handleKeyboardTriggers();
      this.updatePlayer(delta);
      this.updateBoss(delta);
      this.updateProjectiles(delta);
      this.updateMinions(delta);
    } else {
      this.pauseAllBodies();
    }

    this.syncVisuals();

    this.hudEmitAccumulatorMs += delta;
    if (this.hudEmitAccumulatorMs >= 50) {
      this.hudEmitAccumulatorMs = 0;
      this.emitHudState();
      this.emitBossHudState();
    }
  }

  private pauseAllBodies(): void {
    const pBody = this.playerBody.body as Phaser.Physics.Arcade.Body;
    pBody.setVelocity(0, 0);
    const bBody = this.boss.bodyObj.body as Phaser.Physics.Arcade.Body;
    bBody.setVelocity(0, 0);
    for (const minion of this.minions) {
      const mBody = minion.bodyObj.body as Phaser.Physics.Arcade.Body;
      mBody.setVelocity(0, 0);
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
      const slot0 = this.equippedSkills[0];
      if (slot0) this.trySwordSkill(slot0);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.e) || Phaser.Input.Keyboard.JustDown(this.keys.two)) {
      const slot1 = this.equippedSkills[1];
      if (slot1) this.trySwordSkill(slot1);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.r) || Phaser.Input.Keyboard.JustDown(this.keys.three)) {
      const slot2 = this.equippedSkills[2];
      if (slot2) this.trySwordSkill(slot2);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.f) || Phaser.Input.Keyboard.JustDown(this.keys.four)) {
      const slot3 = this.equippedSkills[3];
      if (slot3) this.trySwordSkill(slot3);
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
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y };
  }

  // --- Ações do Jogador ---
  private canStartOffense(): boolean {
    if (this.playerState === 'idle') return true;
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
    this.parryWindowTimerMs = PARRY_WINDOW_MS + this.skillBonuses.parryWindowBonusMs;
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
    const staminaCost = Math.max(
      4,
      Math.round(STAMINA_COST_LIGHT * (1 - this.skillBonuses.lightStaminaDiscount))
    );
    if (this.playerStamina < staminaCost) return;

    this.spendStamina(staminaCost);
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;

    this.lightComboStep = this.lightComboResetTimerMs > 0 ? (this.lightComboStep % 3) + 1 : 1;
    this.lightComboResetTimerMs = 620;

    const specs: Record<
      number,
      { mv: number; poise: number; start: number; active: number; rec: number; range: number; arc: number }
    > = {
      1: { mv: 1.0, poise: 18, start: 95, active: 80, rec: 145, range: 86, arc: Phaser.Math.DegToRad(58) },
      2: { mv: 1.05, poise: 20, start: 90, active: 80, rec: 155, range: 88, arc: Phaser.Math.DegToRad(62) },
      3: { mv: 1.25, poise: 28, start: 125, active: 90, rec: 220, range: 98, arc: Phaser.Math.DegToRad(72) },
    };
    const chosen = specs[this.lightComboStep] ?? specs[1]!;
    const recoveryMs =
      this.lightComboStep === 3
        ? Math.round(chosen.rec * (1 - this.skillBonuses.lightRecoveryReduce))
        : chosen.rec;

    this.startPlayerAttack({
      id: `light-${this.lightComboStep}`,
      motionValue: chosen.mv,
      basePoiseDamage: chosen.poise,
      range: chosen.range,
      arcHalfRad: chosen.arc,
      isSwordSkill: false,
      isHeavy: false,
      startupMs: chosen.start,
      activeMs: chosen.active,
      recoveryMs,
      dashSpeed: 125,
      auraColor: 0xe0f2fe,
      spGainOnHit: SP_GAIN_LIGHT_HIT,
      hitTargetIds: new Set(),
    });
  }

  private tryHeavyAttack(): void {
    if (!this.canStartOffense()) return;
    if (this.playerStamina < STAMINA_COST_HEAVY) return;

    this.spendStamina(STAMINA_COST_HEAVY);
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;
    this.lightComboStep = 0;

    this.startPlayerAttack({
      id: 'heavy-cleave',
      motionValue: 1.65,
      basePoiseDamage: 55,
      range: 102,
      arcHalfRad: Phaser.Math.DegToRad(78),
      isSwordSkill: false,
      isHeavy: true,
      startupMs: 230,
      activeMs: 100,
      recoveryMs: 280,
      dashSpeed: 155,
      auraColor: 0xfbbf24,
      spGainOnHit: SP_GAIN_HEAVY_HIT,
      hitTargetIds: new Set(),
    });
  }

  private trySwordSkill(skill: SwordSkillConfig): void {
    const canSkillConnect =
      this.skillBonuses.skillConnectEnabled &&
      this.playerState === 'post_motion_lock' &&
      this.playerStateTimerMs <= 180 &&
      this.lastSwordSkillId !== skill.id;

    if (this.playerState !== 'idle' && !canSkillConnect) return;
    const currentCd = this.skillCooldowns[skill.id] ?? 0;
    if (currentCd > 0) return;
    if (this.playerSp < skill.spCost) return;

    this.playerSp = Math.max(0, this.playerSp - skill.spCost);
    this.skillCooldowns[skill.id] = skill.cooldownMs;
    this.isGuardHeld = false;
    this.parryWindowTimerMs = 0;
    this.lightComboStep = 0;
    this.lastSwordSkillId = skill.id;

    this.spawnSkillActivationRing(this.playerBody.x, this.playerBody.y, skill.auraNum);
    this.spawnFloatingText(
      this.playerBody.x,
      this.playerBody.y - 42,
      canSkillConnect ? `SKILL CONNECT • ${skill.name.toUpperCase()}` : skill.name.toUpperCase(),
      skill.auraHex,
      15
    );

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
      hitTargetIds: new Set(),
      isAoeBurst: skill.isAoeBurst,
      extraArmorPen: skill.extraArmorPen,
      extraCritRate: skill.extraCritRate,
      extraDamageBonus: canSkillConnect ? 0.15 : 0,
    };

    this.playerState = 'skill_startup';
    this.playerStateTimerMs = skill.startupMs;
    this.playPlayerSpriteAnim('hero-swordsman-skill', false);
  }

  private startPlayerAttack(attack: ActivePlayerAttack): void {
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

    if (this.dodgeCooldownTimerMs > 0) this.dodgeCooldownTimerMs = Math.max(0, this.dodgeCooldownTimerMs - delta);
    if (this.parryWindowTimerMs > 0) this.parryWindowTimerMs = Math.max(0, this.parryWindowTimerMs - delta);
    if (this.lightComboResetTimerMs > 0) this.lightComboResetTimerMs = Math.max(0, this.lightComboResetTimerMs - delta);
    if (this.evasiveFocusTimerMs > 0) this.evasiveFocusTimerMs = Math.max(0, this.evasiveFocusTimerMs - delta);
    if (this.ironWillInvulnTimerMs > 0) this.ironWillInvulnTimerMs = Math.max(0, this.ironWillInvulnTimerMs - delta);

    if (this.comboDecayTimerMs > 0) {
      this.comboDecayTimerMs = Math.max(0, this.comboDecayTimerMs - delta);
      if (this.comboDecayTimerMs === 0) this.comboCount = 0;
    }

    for (const skill of this.equippedSkills) {
      const cd = this.skillCooldowns[skill.id] ?? 0;
      if (cd > 0) this.skillCooldowns[skill.id] = Math.max(0, cd - delta);
    }

    if (this.staminaRegenDelayTimerMs > 0) {
      this.staminaRegenDelayTimerMs = Math.max(0, this.staminaRegenDelayTimerMs - delta);
    } else if (this.playerState !== 'dodge') {
      const regen = computeStaminaRegenPerSec(DEFAULT_PLAYER_ATTRIBUTES.agi, this.isGuardHeld);
      this.playerStamina = Math.min(this.playerStats.maxStamina, this.playerStamina + regen * dtSec);
    }

    const spRegen = computeSpRegenPerSec(DEFAULT_PLAYER_ATTRIBUTES.foc);
    this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spRegen * dtSec);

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

    switch (this.playerState) {
      case 'idle': {
        const isLowHp = this.playerStats.maxHp > 0 && this.playerHp / this.playerStats.maxHp < 0.35;
        const lowHpSpeedMult = isLowHp ? 1 + this.skillBonuses.lowHpMoveSpeedBonus : 1;
        const speedMult = (this.isGuardHeld ? 0.45 : 1.0) * lowHpSpeedMult;
        body.setVelocity(move.x * this.playerStats.moveSpeed * speedMult, move.y * this.playerStats.moveSpeed * speedMult);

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
          if (this.currentAttack.isAoeBurst) {
            this.spawnSonicLeapExplosion(this.playerBody.x, this.playerBody.y);
            this.resolvePlayerAttackHits(this.currentAttack);
            this.cameras.main.shake(150, 0.008);
          }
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
    if (this.ironWillInvulnTimerMs > 0) return true;
    if (this.playerState !== 'dodge') return false;
    return (
      this.dodgeElapsedMs >= DODGE_IFRAME_START_MS &&
      this.dodgeElapsedMs <= DODGE_IFRAME_START_MS + DODGE_IFRAMES_MS
    );
  }

  private countNearbyHostiles(radiusPx: number): number {
    let count = 0;
    if (this.boss.aiState !== 'dead') {
      const d = Phaser.Math.Distance.Between(
        this.playerBody.x,
        this.playerBody.y,
        this.boss.bodyObj.x,
        this.boss.bodyObj.y
      );
      if (d <= radiusPx + 24) count += 1;
    }
    for (const m of this.minions) {
      if (m.aiState === 'dead') continue;
      if (Phaser.Math.Distance.Between(this.playerBody.x, this.playerBody.y, m.bodyObj.x, m.bodyObj.y) <= radiusPx) {
        count += 1;
      }
    }
    return count;
  }

  private resolvePlayerAttackHits(attack: ActivePlayerAttack): void {
    // 1. Checar acerto em Varkul
    if (this.boss.aiState !== 'dead' && !attack.hitTargetIds.has('boss')) {
      const dist = Phaser.Math.Distance.Between(
        this.playerBody.x,
        this.playerBody.y,
        this.boss.bodyObj.x,
        this.boss.bodyObj.y
      );
      if (dist <= attack.range + 42) {
        let hitAngleOk = true;
        if (!attack.isAoeBurst) {
          const angleToBoss = Phaser.Math.Angle.Between(
            this.playerBody.x,
            this.playerBody.y,
            this.boss.bodyObj.x,
            this.boss.bodyObj.y
          );
          const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToBoss - this.playerAimAngle));
          hitAngleOk = diff <= attack.arcHalfRad + 0.18;
        }
        if (hitAngleOk) {
          attack.hitTargetIds.add('boss');
          this.applyPlayerHitToBoss(attack);
        }
      }
    }

    // 2. Checar acerto nos Sentinelas invocados
    for (const minion of this.minions) {
      const key = `minion-${minion.uid}`;
      if (minion.aiState === 'dead' || attack.hitTargetIds.has(key)) continue;
      const dist = Phaser.Math.Distance.Between(
        this.playerBody.x,
        this.playerBody.y,
        minion.bodyObj.x,
        minion.bodyObj.y
      );
      if (dist > attack.range + 22) continue;

      if (!attack.isAoeBurst) {
        const angleToM = Phaser.Math.Angle.Between(
          this.playerBody.x,
          this.playerBody.y,
          minion.bodyObj.x,
          minion.bodyObj.y
        );
        const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToM - this.playerAimAngle));
        if (diff > attack.arcHalfRad) continue;
      }

      attack.hitTargetIds.add(key);
      this.applyPlayerHitToMinion(minion, attack);
    }
  }

  private applyPlayerHitToBoss(attack: ActivePlayerAttack): void {
    const boss = this.boss;
    if (boss.aiState === 'dead') return;

    if (boss.invulnerable) {
      this.spawnFloatingText(boss.bodyObj.x, boss.bodyObj.y - 46, 'INVULNERÁVEL', '#94a3b8', 15);
      return;
    }

    // Postura Defensiva de Varkul na Fase 1
    let bossBlockingFront = false;
    if (boss.aiState === 'defensive_stance') {
      const angleFromBoss = Phaser.Math.Angle.Between(
        boss.bodyObj.x,
        boss.bodyObj.y,
        this.playerBody.x,
        this.playerBody.y
      );
      const facingDiff = Math.abs(Phaser.Math.Angle.Wrap(angleFromBoss - boss.aimAngle));
      const isFrontal = facingDiff <= Phaser.Math.DegToRad(85);

      if (isFrontal) {
        if (attack.isHeavy || attack.isSwordSkill) {
          // Ataque Pesado ou Sword Skill quebra a guarda defensiva de Varkul!
          boss.aiState = 'staggered';
          boss.staggerTimerMs = STAGGER_BOSS_DURATION_MS;
          boss.poise = Math.max(0, boss.poise - 75);
          this.spawnParrySparkVfx(boss.bodyObj.x, boss.bodyObj.y - 10);
          this.spawnFloatingText(boss.bodyObj.x, boss.bodyObj.y - 60, 'ESCUDO QUEBRADO!', '#facc15', 18);
          this.cameras.main.shake(150, 0.008);
        } else {
          bossBlockingFront = true;
        }
      }
    }

    const isExposed = boss.exposedTimerMs > 0;
    const isStaggered = boss.staggerTimerMs > 0;
    const isLowHp = this.playerStats.maxHp > 0 && this.playerHp / this.playerStats.maxHp < 0.35;
    const isOutnumbered = this.countNearbyHostiles(140) >= 2;
    const barMinHp = Math.max(0, (boss.def.totalBars - boss.currentPhase) * boss.barHpValue);
    const hpInBar = Math.max(0, boss.hp - barMinHp);
    const barBelow25 = boss.barHpValue > 0 && hpInBar / boss.barHpValue < 0.25;

    let skillPowerBonus = attack.extraDamageBonus ?? 0;
    if (attack.isSwordSkill) skillPowerBonus += this.skillBonuses.skillDamagePercent;
    if (isLowHp) skillPowerBonus += this.skillBonuses.lowHpDamageBonus;
    if (isOutnumbered) skillPowerBonus += this.skillBonuses.multiEnemyDamageBonus;
    if (barBelow25) skillPowerBonus += this.skillBonuses.lastAttackerDamageBonus;
    if (this.evasiveFocusTimerMs > 0 && this.skillBonuses.evasiveFocusAtkBonus > 0) {
      skillPowerBonus += this.skillBonuses.evasiveFocusAtkBonus;
      this.evasiveFocusTimerMs = 0;
    }

    const effectiveCritRate = Math.min(
      0.95,
      this.playerStats.critRate +
        (attack.extraCritRate ?? 0) +
        (isLowHp ? this.skillBonuses.lowHpCritRateBonus : 0)
    );
    const effectiveExposeMult = EXPOSED_MULTIPLIER + this.skillBonuses.exposeMultBonus;
    const effectiveArmorPen = this.skillBonuses.armorPenPercent + (attack.extraArmorPen ?? 0);

    const result = calculateDamage({
      attackerAtk: this.playerStats.atk,
      attackerStr: DEFAULT_PLAYER_ATTRIBUTES.str,
      attackerCritRate: effectiveCritRate,
      attackerCritMult: this.playerStats.critMult,
      motionValue: attack.motionValue,
      skillPowerBonus,
      basePoiseDamage: attack.basePoiseDamage,
      poiseDamageMultiplier: 1 + this.skillBonuses.poiseDamagePercent,
      targetDef: BOSS_BASE_DEF,
      armorPenPercent: effectiveArmorPen,
      targetCurrentPoise: boss.poise,
      isExposed,
      exposeMultiplier: effectiveExposeMult,
      isStaggered,
      isBlocking: bossBlockingFront,
      blockDamageMultiplier: 0.35,
    });

    boss.hp = Math.max(0, boss.hp - result.finalDamage);
    boss.poise = Math.max(0, boss.poise - result.poiseDamage);
    boss.timeSinceHitMs = 0;

    if (attack.spGainOnHit > 0) {
      this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + attack.spGainOnHit);
    }

    this.comboCount += 1;
    this.comboDecayTimerMs = 3400;
    if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;

    // Flash de impacto
    if (boss.usesSprite && boss.visual instanceof Phaser.GameObjects.Sprite) {
      const sp = boss.visual;
      sp.setTintFill(0xffffff);
      this.time.delayedCall(75, () => {
        if (boss.aiState !== 'dead') sp.clearTint();
      });
    }

    // Texto de dano estilizado
    let dmgColor = '#f8fafc';
    let dmgSize = 20;
    let label = `${result.finalDamage}`;
    if (bossBlockingFront) {
      dmgColor = '#93c5fd';
      dmgSize = 15;
      label = `${result.finalDamage} (ESCUDO)`;
    } else if (isExposed) {
      dmgColor = '#22d3ee';
      dmgSize = 26;
      label = `${result.finalDamage}!!`;
    } else if (result.isCrit) {
      dmgColor = '#fde047';
      dmgSize = 24;
      label = `${result.finalDamage}!`;
    } else if (attack.isSwordSkill) {
      dmgColor = '#7dd3fc';
      dmgSize = 22;
    }
    this.spawnFloatingText(boss.bodyObj.x, boss.bodyObj.y - 44, label, dmgColor, dmgSize);

    // Sangramento & Hemorragia
    if (boss.hp > 0 && !bossBlockingFront && this.skillBonuses.bleedOnCrit && (result.isCrit || attack.isSwordSkill)) {
      boss.bleedStacks = Math.min(5, boss.bleedStacks + 1);
      boss.bleedDurationMs = 5000;
      if (boss.bleedStacks >= 5 && this.skillBonuses.hemorrhageBurstMult > 0) {
        const burstDmg = Math.max(1, Math.floor(this.playerStats.atk * this.skillBonuses.hemorrhageBurstMult));
        boss.hp = Math.max(0, boss.hp - burstDmg);
        boss.bleedStacks = 0;
        boss.bleedDurationMs = 0;
        this.spawnFloatingText(boss.bodyObj.x, boss.bodyObj.y - 72, `HEMORRAGIA! -${burstDmg}`, '#ef4444', 20);
      }
    }

    // Hitstop e Screen Shake
    if (attack.isSwordSkill) {
      this.hitstopTimerMs = Math.max(this.hitstopTimerMs, HITSTOP_SKILL_MS);
      this.cameras.main.shake(120, 0.006);
    } else if (result.isCrit || isExposed) {
      this.hitstopTimerMs = Math.max(this.hitstopTimerMs, HITSTOP_CRIT_MS);
      this.cameras.main.shake(95, 0.005);
    }

    // Quebra de postura (Stagger)
    if (result.poiseBroken && boss.hp > 0 && boss.aiState !== 'exposed' && boss.aiState !== 'phase_transition') {
      boss.aiState = 'staggered';
      boss.staggerTimerMs = STAGGER_BOSS_DURATION_MS;
      boss.poise = 0;
      this.clearBossTelegraph();
      this.spawnFloatingText(boss.bodyObj.x, boss.bodyObj.y - 66, 'POSTURA QUEBRADA!', '#facc15', 18);

      if (this.skillBonuses.staggerStaminaRecover > 0) {
        this.playerStamina = Math.min(
          this.playerStats.maxStamina,
          this.playerStamina + this.skillBonuses.staggerStaminaRecover
        );
      }
      if (this.skillBonuses.staggerCooldownReduceMs > 0) {
        for (const sk of this.equippedSkills) {
          const cd = this.skillCooldowns[sk.id] ?? 0;
          if (cd > 0) {
            this.skillCooldowns[sk.id] = Math.max(0, cd - this.skillBonuses.staggerCooldownReduceMs);
          }
        }
      }
    }

    this.checkBossPhaseOrDeath();
  }

  private checkBossPhaseOrDeath(): void {
    const boss = this.boss;
    if (boss.aiState === 'dead') return;

    // Transição Fase 1 -> Fase 2 (1200 HP)
    if (boss.currentPhase === 1 && boss.hp <= boss.barHpValue * 2) {
      boss.hp = boss.barHpValue * 2;
      this.triggerBossPhaseTransition(2);
      return;
    }

    // Transição Fase 2 -> Fase 3 (600 HP)
    if (boss.currentPhase === 2 && boss.hp <= boss.barHpValue) {
      boss.hp = boss.barHpValue;
      this.triggerBossPhaseTransition(3);
      return;
    }

    // Derrota do Chefe!
    if (boss.hp <= 0) {
      this.handleBossDeath();
    }
  }

  private triggerBossPhaseTransition(nextPhase: 2 | 3): void {
    const boss = this.boss;
    boss.currentPhase = nextPhase;
    boss.aiState = 'phase_transition';
    boss.stateTimerMs = 1250;
    boss.invulnerable = true;
    boss.exposedTimerMs = 0;
    boss.staggerTimerMs = 0;
    boss.poise = boss.maxPoise;
    this.clearBossTelegraph();

    const bBody = boss.bodyObj.body as Phaser.Physics.Arcade.Body;
    bBody.setVelocity(0, 0);

    // Empurra jogador com onda de choque segura (sem dano)
    const pushAngle = Phaser.Math.Angle.Between(
      boss.bodyObj.x,
      boss.bodyObj.y,
      this.playerBody.x,
      this.playerBody.y
    );
    const dist = Phaser.Math.Distance.Between(
      boss.bodyObj.x,
      boss.bodyObj.y,
      this.playerBody.x,
      this.playerBody.y
    );
    if (dist < 240) {
      const pBody = this.playerBody.body as Phaser.Physics.Arcade.Body;
      pBody.setVelocity(Math.cos(pushAngle) * 340, Math.sin(pushAngle) * 340);
    }

    const waveColor = nextPhase === 2 ? 0x38bdf8 : 0xef4444;
    const wave = this.add.circle(boss.bodyObj.x, boss.bodyObj.y, 28, waveColor, 0.25).setStrokeStyle(5, waveColor, 1).setDepth(14);
    this.tweens.add({
      targets: wave,
      scale: 8.5,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => wave.destroy(),
    });

    this.cameras.main.shake(320, 0.013);
    this.cameras.main.flash(220, nextPhase === 2 ? 56 : 220, nextPhase === 2 ? 189 : 38, nextPhase === 2 ? 248 : 38);

    this.swapBossVisualForPhase(nextPhase);

    if (nextPhase === 2) {
      this.bossHud?.showPhaseTransition(
        2,
        'ESCUDO QUEBRADO — VARKUL SACA A NODACHI!',
        'FASE 2 • ONDAS DE CHOQUE DE COBALTO & COMBOS RÁPIDOS'
      );
      this.spawnPolygonalShatter(boss.bodyObj.x, boss.bodyObj.y, 0x38bdf8, 20);
    } else {
      this.bossHud?.showPhaseTransition(
        3,
        'FÚRIA CARMESIM DESPERTADA!',
        'FASE 3 • SALTOS INDEFENSÁVEIS & REFORÇO DE SENTINELAS'
      );
      this.spawnPolygonalShatter(boss.bodyObj.x, boss.bodyObj.y, 0xef4444, 24);
      if (!boss.summonedSentinels) {
        boss.summonedSentinels = true;
        this.summonPhase3Sentinels();
      }
    }

    this.emitBossHudState();
  }

  // --- Máquina de Estado Multi-Fase de Varkul ---
  private updateBoss(delta: number): void {
    const boss = this.boss;
    if (boss.aiState === 'dead') return;

    const bBody = boss.bodyObj.body as Phaser.Physics.Arcade.Body;
    const dtSec = delta / 1000;

    // Sangramento contínuo
    if (boss.bleedStacks > 0 && boss.bleedDurationMs > 0) {
      boss.bleedDurationMs = Math.max(0, boss.bleedDurationMs - delta);
      boss.bleedTickAccMs += delta;
      if (boss.bleedTickAccMs >= 1000) {
        boss.bleedTickAccMs -= 1000;
        const bleedDmg = Math.max(1, Math.floor(this.playerStats.atk * 0.08 * boss.bleedStacks));
        if (!boss.invulnerable) {
          boss.hp = Math.max(0, boss.hp - bleedDmg);
          this.spawnFloatingText(boss.bodyObj.x, boss.bodyObj.y - 38, `-${bleedDmg}`, '#fb7185', 14);
          this.checkBossPhaseOrDeath();
          if (boss.hp <= 0) return;
        }
      }
      if (boss.bleedDurationMs <= 0) boss.bleedStacks = 0;
    }

    // Regeneração de postura fora de hit
    boss.timeSinceHitMs += delta;
    if (
      boss.timeSinceHitMs >= POISE_REGEN_DELAY_MS &&
      boss.aiState !== 'staggered' &&
      boss.aiState !== 'exposed' &&
      boss.poise < boss.maxPoise
    ) {
      boss.poise = Math.min(boss.maxPoise, boss.poise + boss.maxPoise * POISE_REGEN_RATE_RATIO * dtSec);
    }

    if (boss.attackCooldownMs > 0) {
      boss.attackCooldownMs = Math.max(0, boss.attackCooldownMs - delta);
    }

    const phaseDef = boss.def.phases[boss.currentPhase - 1];
    const speedMult = phaseDef?.speedMultiplier ?? 1.0;
    const moveSpeed = BOSS_BASE_SPEED * speedMult;

    const distToPlayer = Phaser.Math.Distance.Between(
      boss.bodyObj.x,
      boss.bodyObj.y,
      this.playerBody.x,
      this.playerBody.y
    );
    const angleToPlayer = Phaser.Math.Angle.Between(
      boss.bodyObj.x,
      boss.bodyObj.y,
      this.playerBody.x,
      this.playerBody.y
    );

    switch (boss.aiState) {
      case 'intro': {
        bBody.setVelocity(0, 0);
        boss.aimAngle = angleToPlayer;
        boss.stateTimerMs -= delta;
        if (boss.stateTimerMs <= 0) {
          boss.invulnerable = false;
          boss.aiState = 'chase';
        }
        break;
      }

      case 'phase_transition': {
        bBody.setVelocity(0, 0);
        boss.stateTimerMs -= delta;
        if (boss.stateTimerMs <= 0) {
          boss.invulnerable = false;
          boss.aiState = 'chase';
          boss.attackCooldownMs = 450;
        }
        break;
      }

      case 'exposed': {
        bBody.setVelocity(0, 0);
        boss.exposedTimerMs -= delta;
        boss.statusLabel.setText('EXPOSTO 2.2x').setColor('#22d3ee').setVisible(true);
        if (boss.exposedTimerMs <= 0) {
          boss.exposedTimerMs = 0;
          boss.poise = boss.maxPoise;
          boss.statusLabel.setVisible(false);
          boss.aiState = 'chase';
          boss.attackCooldownMs = 500;
        }
        break;
      }

      case 'staggered': {
        bBody.setVelocity(0, 0);
        boss.staggerTimerMs -= delta;
        boss.statusLabel.setText('ATORDOADO').setColor('#facc15').setVisible(true);
        if (boss.staggerTimerMs <= 0) {
          boss.staggerTimerMs = 0;
          boss.poise = boss.maxPoise;
          boss.statusLabel.setVisible(false);
          boss.aiState = 'chase';
          boss.attackCooldownMs = 450;
        }
        break;
      }

      case 'defensive_stance': {
        // Postura defensiva de Escudo na Fase 1 (move lentamente voltado ao jogador)
        boss.aimAngle = angleToPlayer;
        bBody.setVelocity(Math.cos(angleToPlayer) * 42, Math.sin(angleToPlayer) * 42);
        boss.statusLabel.setText('ESCUDO (USE PESADO/SKILL)').setColor('#93c5fd').setVisible(true);
        boss.stateTimerMs -= delta;
        if (boss.stateTimerMs <= 0) {
          boss.statusLabel.setVisible(false);
          boss.aiState = 'chase';
          boss.attackCooldownMs = 480;
        }
        break;
      }

      case 'chase': {
        boss.statusLabel.setVisible(false);
        boss.aimAngle = angleToPlayer;
        bBody.setVelocity(Math.cos(angleToPlayer) * moveSpeed, Math.sin(angleToPlayer) * moveSpeed);

        if (boss.attackCooldownMs <= 0) {
          this.chooseNextBossPattern(distToPlayer, angleToPlayer);
        }
        break;
      }

      case 'telegraph': {
        bBody.setVelocity(0, 0);
        boss.stateTimerMs -= delta;

        // Salto Esmagador Carmesim: Varkul sobe no ar durante telegraph e trava alvo nos primeiros 300ms
        if (boss.activePattern === 'crimson-leap-slam') {
          const elapsed = boss.telegraphDurationMs - boss.stateTimerMs;
          if (elapsed < 260) {
            boss.targetX = Phaser.Math.Clamp(this.playerBody.x, 96, ARENA_WIDTH - 96);
            boss.targetY = Phaser.Math.Clamp(this.playerBody.y, 96, ARENA_HEIGHT - 96);
          }
          boss.visual.setAlpha(0.28);
        }

        const progress = Phaser.Math.Clamp(1 - boss.stateTimerMs / Math.max(1, boss.telegraphDurationMs), 0, 1);
        this.drawBossTelegraph(progress);

        if (boss.stateTimerMs <= 0) {
          this.clearBossTelegraph();
          this.enterBossAttackExecution();
        }
        break;
      }

      case 'attack': {
        this.updateBossAttackExecution(delta);
        break;
      }

      case 'recover': {
        bBody.setVelocity(0, 0);
        boss.stateTimerMs -= delta;
        if (boss.stateTimerMs <= 0) {
          boss.aiState = 'chase';
          boss.attackCooldownMs = boss.currentPhase === 1 ? 700 : boss.currentPhase === 2 ? 520 : 420;
        }
        break;
      }
    }

    this.drawBossAura();
    boss.statusLabel.setPosition(boss.bodyObj.x, boss.bodyObj.y - 76);
  }

  private chooseNextBossPattern(distToPlayer: number, angleToPlayer: number): void {
    const boss = this.boss;
    boss.patternCounter += 1;
    boss.aimAngle = angleToPlayer;
    boss.patternStep = 0;
    boss.attackHasHit = false;

    if (boss.currentPhase === 1) {
      // Fase 1: Corte de Machado (âmbar), Investida de Escudo (carmesim), Postura Defensiva
      if (boss.patternCounter % 4 === 0 && distToPlayer < 260) {
        boss.activePattern = 'defensive-stance';
        boss.aiState = 'defensive_stance';
        boss.stateTimerMs = 2200;
        return;
      }
      if (distToPlayer > 175 || boss.patternCounter % 3 === 0) {
        this.startBossTelegraph('shield-charge', true, 650, angleToPlayer);
      } else {
        this.startBossTelegraph('axe-slash', false, 600, angleToPlayer);
      }
      return;
    }

    if (boss.currentPhase === 2) {
      // Fase 2: Onda de Choque de Cobalto (âmbar 550ms) + Combo Duplo de Nodachi (âmbar)
      if (distToPlayer > 190 || boss.patternCounter % 2 === 1) {
        this.startBossTelegraph('cobalt-shockwave', false, 550, angleToPlayer);
      } else {
        this.startBossTelegraph('nodachi-double-combo', false, 500, angleToPlayer);
      }
      return;
    }

    // Fase 3: Salto Esmagador Carmesim (carmesim 700ms) + Fúria Circular 360° (âmbar 560ms) + Onda ocasional
    if (distToPlayer > 210 || boss.patternCounter % 3 === 1) {
      boss.targetX = Phaser.Math.Clamp(this.playerBody.x, 96, ARENA_WIDTH - 96);
      boss.targetY = Phaser.Math.Clamp(this.playerBody.y, 96, ARENA_HEIGHT - 96);
      this.startBossTelegraph('crimson-leap-slam', true, 700, angleToPlayer);
    } else if (boss.patternCounter % 3 === 2) {
      this.startBossTelegraph('crimson-whirlwind-360', false, 560, angleToPlayer);
    } else {
      this.startBossTelegraph('cobalt-shockwave', false, 500, angleToPlayer);
    }
  }

  private startBossTelegraph(
    pattern: BossPatternId,
    isCrimson: boolean,
    durationMs: number,
    aimAngle: number
  ): void {
    const boss = this.boss;
    boss.activePattern = pattern;
    boss.isCrimsonAttack = isCrimson;
    boss.telegraphDurationMs = durationMs;
    boss.stateTimerMs = durationMs;
    boss.aimAngle = aimAngle;
    boss.attackHasHit = false;
    boss.aiState = 'telegraph';

    // Flash de aviso visual sobre Varkul
    const flashColor = isCrimson ? 0xef4444 : 0xf59e0b;
    const ring = this.add.circle(boss.bodyObj.x, boss.bodyObj.y - 12, 18, flashColor, 0.25).setStrokeStyle(3, flashColor, 1).setDepth(15);
    this.tweens.add({
      targets: ring,
      scale: 2.6,
      alpha: 0,
      duration: 240,
      onComplete: () => ring.destroy(),
    });
  }

  private drawBossTelegraph(progress: number): void {
    const boss = this.boss;
    const g = boss.telegraphGfx;
    g.clear();

    const color = boss.isCrimsonAttack ? 0xef4444 : 0xf59e0b;
    const fillAlpha = 0.14 + progress * 0.34;
    const bx = boss.bodyObj.x;
    const by = boss.bodyObj.y;

    if (boss.activePattern === 'axe-slash' || boss.activePattern === 'nodachi-double-combo') {
      const range = boss.activePattern === 'nodachi-double-combo' ? 162 : 148;
      const halfArc = boss.activePattern === 'nodachi-double-combo' ? Phaser.Math.DegToRad(72) : Phaser.Math.DegToRad(64);
      g.fillStyle(color, fillAlpha);
      g.beginPath();
      g.moveTo(bx, by);
      g.arc(bx, by, range * (0.3 + 0.7 * progress), boss.aimAngle - halfArc, boss.aimAngle + halfArc, false);
      g.closePath();
      g.fillPath();

      g.lineStyle(2.5, color, 0.95);
      g.beginPath();
      g.moveTo(bx, by);
      g.arc(bx, by, range, boss.aimAngle - halfArc, boss.aimAngle + halfArc, false);
      g.closePath();
      g.strokePath();
      return;
    }

    if (boss.activePattern === 'shield-charge' || boss.activePattern === 'cobalt-shockwave') {
      const len = boss.activePattern === 'shield-charge' ? 270 : 320;
      const halfW = boss.activePattern === 'shield-charge' ? 34 : 44;
      const cos = Math.cos(boss.aimAngle);
      const sin = Math.sin(boss.aimAngle);
      const px = -sin * halfW;
      const py = cos * halfW;

      const curLen = len * (0.2 + 0.8 * progress);
      g.fillStyle(color, fillAlpha);
      g.beginPath();
      g.moveTo(bx + px, by + py);
      g.lineTo(bx + cos * curLen + px, by + sin * curLen + py);
      g.lineTo(bx + cos * curLen - px, by + sin * curLen - py);
      g.lineTo(bx - px, by - py);
      g.closePath();
      g.fillPath();

      g.lineStyle(2.5, color, 0.95);
      g.beginPath();
      g.moveTo(bx + px, by + py);
      g.lineTo(bx + cos * len + px, by + sin * len + py);
      g.lineTo(bx + cos * len - px, by + sin * len - py);
      g.lineTo(bx - px, by - py);
      g.closePath();
      g.strokePath();
      return;
    }

    if (boss.activePattern === 'crimson-leap-slam') {
      const radius = 150;
      g.fillStyle(0xef4444, fillAlpha);
      g.fillCircle(boss.targetX, boss.targetY, radius * (0.25 + 0.75 * progress));
      g.lineStyle(3, 0xef4444, 0.98);
      g.strokeCircle(boss.targetX, boss.targetY, radius);

      if (this.textures.exists('vfx-telegraph-crimson')) {
        if (!boss.telegraphSprite) {
          boss.telegraphSprite = this.add.image(boss.targetX, boss.targetY, 'vfx-telegraph-crimson').setDepth(7);
        }
        boss.telegraphSprite.setPosition(boss.targetX, boss.targetY);
        boss.telegraphSprite.setScale((radius * 2) / 128);
        boss.telegraphSprite.setAlpha(0.55 + progress * 0.45);
        boss.telegraphSprite.setVisible(true);
      }
      return;
    }

    if (boss.activePattern === 'crimson-whirlwind-360') {
      const radius = 152;
      g.fillStyle(color, fillAlpha);
      g.fillCircle(bx, by, radius * (0.25 + 0.75 * progress));
      g.lineStyle(3, color, 0.95);
      g.strokeCircle(bx, by, radius);
    }
  }

  private clearBossTelegraph(): void {
    this.boss.telegraphGfx.clear();
    if (this.boss.telegraphSprite) {
      this.boss.telegraphSprite.setVisible(false);
    }
    this.boss.visual.setAlpha(1);
  }

  private enterBossAttackExecution(): void {
    const boss = this.boss;
    boss.aiState = 'attack';
    boss.attackHasHit = false;

    switch (boss.activePattern) {
      case 'axe-slash': {
        boss.stateTimerMs = 150;
        this.spawnBossSlashArc(boss.bodyObj.x, boss.bodyObj.y, boss.aimAngle, 148, 0xf59e0b);
        break;
      }
      case 'shield-charge': {
        boss.stateTimerMs = 360;
        break;
      }
      case 'cobalt-shockwave': {
        boss.stateTimerMs = 140;
        this.spawnCobaltShockwaveProjectile(boss.bodyObj.x, boss.bodyObj.y, boss.aimAngle);
        this.cameras.main.shake(110, 0.005);
        break;
      }
      case 'nodachi-double-combo': {
        boss.stateTimerMs = 140;
        this.spawnBossSlashArc(boss.bodyObj.x, boss.bodyObj.y, boss.aimAngle, 162, 0x38bdf8);
        break;
      }
      case 'crimson-leap-slam': {
        // Teleporta para o ponto de impacto e esmaga a arena!
        boss.bodyObj.setPosition(boss.targetX, boss.targetY);
        boss.visual.setAlpha(1);
        boss.stateTimerMs = 180;
        this.spawnCrimsonSlamVfx(boss.targetX, boss.targetY, 150);
        this.cameras.main.shake(260, 0.013);
        this.damagePillarsInRadius(boss.targetX, boss.targetY, 150, 2);
        break;
      }
      case 'crimson-whirlwind-360': {
        boss.stateTimerMs = 200;
        this.spawnCrimsonWhirlwindVfx(boss.bodyObj.x, boss.bodyObj.y, 152);
        this.cameras.main.shake(200, 0.01);
        this.damagePillarsInRadius(boss.bodyObj.x, boss.bodyObj.y, 152, 1);
        break;
      }
      default: {
        boss.stateTimerMs = 120;
        break;
      }
    }
  }

  private updateBossAttackExecution(delta: number): void {
    const boss = this.boss;
    const bBody = boss.bodyObj.body as Phaser.Physics.Arcade.Body;
    boss.stateTimerMs -= delta;

    const bx = boss.bodyObj.x;
    const by = boss.bodyObj.y;
    const distToPlayer = Phaser.Math.Distance.Between(bx, by, this.playerBody.x, this.playerBody.y);
    const angleToPlayer = Phaser.Math.Angle.Between(bx, by, this.playerBody.x, this.playerBody.y);

    if (boss.activePattern === 'shield-charge') {
      const chargeSpeed = 620;
      bBody.setVelocity(Math.cos(boss.aimAngle) * chargeSpeed, Math.sin(boss.aimAngle) * chargeSpeed);

      // Checa colisão com pilares intactos -> quebra pilar e atordoa Varkul!
      for (const pillar of this.pillars) {
        if (pillar.destroyed) continue;
        if (Phaser.Math.Distance.Between(bx, by, pillar.x, pillar.y) <= 66) {
          this.damagePillar(pillar, 2);
          bBody.setVelocity(0, 0);
          boss.aiState = 'staggered';
          boss.staggerTimerMs = 1500;
          this.spawnFloatingText(bx, by - 66, 'IMPACTO NO PILAR! ATORDOADO!', '#facc15', 17);
          return;
        }
      }

      if (!boss.attackHasHit && distToPlayer <= 66) {
        boss.attackHasHit = true;
        this.applyBossHitToPlayer(BOSS_PHASE_ATK[boss.currentPhase], 1.15, true, 'Investida de Escudo');
      }
    } else if (boss.activePattern === 'axe-slash' || boss.activePattern === 'nodachi-double-combo') {
      const lunge = boss.activePattern === 'nodachi-double-combo' ? 290 : 190;
      bBody.setVelocity(Math.cos(boss.aimAngle) * lunge, Math.sin(boss.aimAngle) * lunge);

      const range = boss.activePattern === 'nodachi-double-combo' ? 162 : 148;
      const halfArc = boss.activePattern === 'nodachi-double-combo' ? Phaser.Math.DegToRad(74) : Phaser.Math.DegToRad(66);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToPlayer - boss.aimAngle));

      if (!boss.attackHasHit && distToPlayer <= range + 16 && diff <= halfArc) {
        boss.attackHasHit = true;
        const mv = boss.activePattern === 'nodachi-double-combo' ? 0.95 : 1.05;
        this.applyBossHitToPlayer(BOSS_PHASE_ATK[boss.currentPhase], mv, false, boss.def.name);
        if (boss.aiState !== 'attack') return; // Pode ter sido aparado!
      }
    } else if (boss.activePattern === 'crimson-leap-slam') {
      bBody.setVelocity(0, 0);
      if (!boss.attackHasHit && distToPlayer <= 152) {
        boss.attackHasHit = true;
        this.applyBossHitToPlayer(BOSS_PHASE_ATK[boss.currentPhase], 1.25, true, 'Salto Esmagador');
      }
    } else if (boss.activePattern === 'crimson-whirlwind-360') {
      bBody.setVelocity(Math.cos(angleToPlayer) * 140, Math.sin(angleToPlayer) * 140);
      if (!boss.attackHasHit && distToPlayer <= 156) {
        boss.attackHasHit = true;
        this.applyBossHitToPlayer(BOSS_PHASE_ATK[boss.currentPhase], 1.1, false, 'Fúria 360°');
        if (boss.aiState !== 'attack') return;
      }
    } else {
      bBody.setVelocity(0, 0);
    }

    if (boss.stateTimerMs <= 0) {
      bBody.setVelocity(0, 0);

      // Segundo golpe do Combo Duplo de Nodachi na Fase 2
      if (boss.activePattern === 'nodachi-double-combo' && boss.patternStep === 0) {
        boss.patternStep = 1;
        this.startBossTelegraph('nodachi-double-combo', false, 380, angleToPlayer);
        return;
      }

      boss.aiState = 'recover';
      boss.stateTimerMs =
        boss.activePattern === 'crimson-whirlwind-360'
          ? 950
          : boss.activePattern === 'crimson-leap-slam'
            ? 800
            : 540;
    }
  }

  // --- Projétil Onda de Choque de Cobalto (Fase 2/3) ---
  private spawnCobaltShockwaveProjectile(x: number, y: number, angle: number): void {
    const speed = 470;
    let visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Graphics;

    if (this.textures.exists('vfx-cobalt-shockwave')) {
      const sp = this.add.sprite(x, y, 'vfx-cobalt-shockwave').setDepth(13);
      sp.setRotation(angle);
      sp.setScale(1.3);
      if (this.anims.exists('vfx-cobalt-shockwave:loop')) {
        sp.play('vfx-cobalt-shockwave:loop');
      }
      visual = sp;
    } else {
      const g = this.add.graphics().setDepth(13);
      g.lineStyle(10, 0x38bdf8, 0.92);
      g.beginPath();
      g.arc(0, 0, 44, -0.95, 0.95, false);
      g.strokePath();
      g.lineStyle(4, 0xe0f2fe, 0.98);
      g.beginPath();
      g.arc(0, 0, 48, -0.82, 0.82, false);
      g.strokePath();
      g.setPosition(x, y);
      g.setRotation(angle);
      visual = g;
    }

    this.projectiles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      radius: 42,
      lifeMs: 1800,
      damageAtk: BOSS_PHASE_ATK[this.boss.currentPhase],
      visual,
      alive: true,
    });
  }

  private updateProjectiles(delta: number): void {
    const dtSec = delta / 1000;

    for (const proj of this.projectiles) {
      if (!proj.alive) continue;
      proj.lifeMs -= delta;
      proj.x += proj.vx * dtSec;
      proj.y += proj.vy * dtSec;
      proj.visual.setPosition(proj.x, proj.y);

      // Fora da arena
      if (
        proj.lifeMs <= 0 ||
        proj.x < WALL_THICKNESS ||
        proj.x > ARENA_WIDTH - WALL_THICKNESS ||
        proj.y < WALL_THICKNESS ||
        proj.y > ARENA_HEIGHT - WALL_THICKNESS
      ) {
        proj.alive = false;
        proj.visual.destroy();
        continue;
      }

      // Colisão com pilares
      let hitPillar = false;
      for (const pillar of this.pillars) {
        if (pillar.destroyed) continue;
        if (Phaser.Math.Distance.Between(proj.x, proj.y, pillar.x, pillar.y) <= proj.radius + 14) {
          this.damagePillar(pillar, 1);
          proj.alive = false;
          proj.visual.destroy();
          hitPillar = true;
          break;
        }
      }
      if (hitPillar) continue;

      // Colisão com o jogador (onda é âmbar -> pode ser aparada ou esquivada!)
      const distPlayer = Phaser.Math.Distance.Between(proj.x, proj.y, this.playerBody.x, this.playerBody.y);
      if (distPlayer <= proj.radius + 12) {
        if (this.isPlayerInvulnerable()) {
          this.handlePlayerIframeDodgeFeedback();
          continue;
        }

        if (this.parryWindowTimerMs > 0) {
          // Parry Perfeito na onda de choque!
          this.parriesLanded += 1;
          this.parryWindowTimerMs = 0;
          const spGain = SP_GAIN_PERFECT_PARRY + this.skillBonuses.parrySpBonus;
          this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spGain);
          this.hitstopTimerMs = HITSTOP_PARRY_MS;
          this.spawnParrySparkVfx(proj.x, proj.y);
          this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 44, `PARRY ONDA! +${spGain} SP`, '#fef08a', 17);
          eventBus.emit('combat:parry-flash', { spGained: spGain, targetName: 'Onda de Cobalto' });
          proj.alive = false;
          proj.visual.destroy();
          continue;
        }

        this.applyDirectDamageToPlayer(proj.damageAtk, 0.92, false);
        proj.alive = false;
        proj.visual.destroy();
      }
    }

    this.projectiles = this.projectiles.filter((p) => p.alive);
  }

  // --- Invocação de Sentinelas na Fase 3 ---
  private summonPhase3Sentinels(): void {
    const data = enemiesJson as EnemiesDataFile;
    const baseDef = data.enemies.find((e) => e.id === 'kobold-sentinel') ??
      data.enemies.find((e) => e.id === 'kobold-scout') ?? {
        id: 'kobold-sentinel',
        name: 'Sentinela Kobold',
        floor: 1,
        tier: 'common' as const,
        maxHp: 170,
        atk: 112,
        def: 26,
        poise: 55,
        moveSpeed: 130,
        expReward: 30,
        colReward: 20,
        spriteAssetId: 'kobold-sentinel',
        telegraphMs: 560,
      };

    const sentinelDef: EnemyDefinition = {
      ...baseDef,
      id: 'kobold-sentinel',
      name: 'Sentinela Kobold',
      maxHp: 165,
      spriteAssetId: this.textures.exists('kobold-sentinel') ? 'kobold-sentinel' : 'kobold-scout',
    };

    const spawnPoints: ReadonlyArray<readonly [number, number]> = [
      [this.boss.bodyObj.x - 110, Math.max(120, this.boss.bodyObj.y - 120)],
      [this.boss.bodyObj.x - 110, Math.min(ARENA_HEIGHT - 120, this.boss.bodyObj.y + 120)],
    ];

    for (const [sx, sy] of spawnPoints) {
      const clampedX = Phaser.Math.Clamp(sx, 110, ARENA_WIDTH - 110);
      const clampedY = Phaser.Math.Clamp(sy, 110, ARENA_HEIGHT - 110);
      const minion = this.createMinionEntity(sentinelDef, clampedX, clampedY);
      this.minions.push(minion);
      this.spawnSkillActivationRing(clampedX, clampedY, 0xef4444);
    }

    eventBus.emit('ui:notification', {
      message: 'VARKUL INVOCOU 2 SENTINELAS KOBOLD!',
      tone: 'danger',
    });
  }

  private createMinionEntity(def: EnemyDefinition, x: number, y: number): MinionEntity {
    const bodyObj = this.physics.add.image(x, y, '__boss_px');
    bodyObj.setVisible(false);
    const body = bodyObj.body as Phaser.Physics.Arcade.Body;
    body.setCircle(16, -14, -14);
    body.setCollideWorldBounds(true);
    this.physics.add.collider(bodyObj, this.wallsGroup);

    let visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
    let usesSprite = false;

    if (this.textures.exists(def.spriteAssetId)) {
      usesSprite = true;
      const sp = this.add.sprite(x, y, def.spriteAssetId).setDepth(10);
      sp.setScale(1.22);
      const loopKey = `${def.spriteAssetId}:loop`;
      if (this.anims.exists(loopKey)) {
        sp.play(loopKey);
      }
      visual = sp;
    } else {
      const c = this.add.container(x, y).setDepth(10);
      const shadow = this.add.ellipse(0, 16, 30, 12, 0x020617, 0.55);
      const torso = this.add.circle(0, 0, 15, 0x7f1d1d).setStrokeStyle(2, 0xf59e0b);
      const shield = this.add.rectangle(-12, 2, 8, 22, 0x64748b).setStrokeStyle(1.5, 0xcbd5e1);
      const spear = this.add.rectangle(16, 0, 22, 4, 0xe2e8f0);
      c.add([shadow, torso, shield, spear]);
      visual = c;
    }

    return {
      uid: this.nextMinionUid++,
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
      attackCooldownMs: 850,
      aimAngle: Math.PI,
      telegraphDurationMs: def.telegraphMs,
      attackHasHit: false,
      exposedTimerMs: 0,
      staggerTimerMs: 0,
      timeSinceHitMs: 0,
      telegraphGfx: this.add.graphics().setDepth(6),
      barGfx: this.add.graphics().setDepth(15),
    };
  }

  private updateMinions(delta: number): void {
    for (const m of this.minions) {
      if (m.aiState === 'dead') continue;
      const body = m.bodyObj.body as Phaser.Physics.Arcade.Body;
      if (m.attackCooldownMs > 0) m.attackCooldownMs = Math.max(0, m.attackCooldownMs - delta);

      const dist = Phaser.Math.Distance.Between(m.bodyObj.x, m.bodyObj.y, this.playerBody.x, this.playerBody.y);
      const angle = Phaser.Math.Angle.Between(m.bodyObj.x, m.bodyObj.y, this.playerBody.x, this.playerBody.y);

      switch (m.aiState) {
        case 'exposed': {
          body.setVelocity(0, 0);
          m.exposedTimerMs -= delta;
          if (m.exposedTimerMs <= 0) {
            m.poise = m.maxPoise;
            m.aiState = 'chase';
          }
          break;
        }
        case 'staggered': {
          body.setVelocity(0, 0);
          m.staggerTimerMs -= delta;
          if (m.staggerTimerMs <= 0) {
            m.poise = m.maxPoise;
            m.aiState = 'chase';
          }
          break;
        }
        case 'chase': {
          m.aimAngle = angle;
          body.setVelocity(Math.cos(angle) * m.def.moveSpeed, Math.sin(angle) * m.def.moveSpeed);
          if (dist <= 90 && m.attackCooldownMs <= 0) {
            m.aiState = 'telegraph';
            m.stateTimerMs = m.telegraphDurationMs;
            m.attackHasHit = false;
          }
          break;
        }
        case 'telegraph': {
          body.setVelocity(0, 0);
          m.stateTimerMs -= delta;
          const progress = Phaser.Math.Clamp(1 - m.stateTimerMs / Math.max(1, m.telegraphDurationMs), 0, 1);
          m.telegraphGfx.clear();
          m.telegraphGfx.fillStyle(0xf59e0b, 0.16 + progress * 0.3);
          m.telegraphGfx.beginPath();
          m.telegraphGfx.moveTo(m.bodyObj.x, m.bodyObj.y);
          m.telegraphGfx.arc(m.bodyObj.x, m.bodyObj.y, 88 * progress, m.aimAngle - 0.75, m.aimAngle + 0.75, false);
          m.telegraphGfx.closePath();
          m.telegraphGfx.fillPath();
          m.telegraphGfx.lineStyle(2, 0xf59e0b, 0.9);
          m.telegraphGfx.beginPath();
          m.telegraphGfx.moveTo(m.bodyObj.x, m.bodyObj.y);
          m.telegraphGfx.arc(m.bodyObj.x, m.bodyObj.y, 88, m.aimAngle - 0.75, m.aimAngle + 0.75, false);
          m.telegraphGfx.closePath();
          m.telegraphGfx.strokePath();

          if (m.stateTimerMs <= 0) {
            m.telegraphGfx.clear();
            m.aiState = 'attack';
            m.stateTimerMs = 120;
          }
          break;
        }
        case 'attack': {
          m.stateTimerMs -= delta;
          body.setVelocity(Math.cos(m.aimAngle) * 190, Math.sin(m.aimAngle) * 190);
          if (!m.attackHasHit && dist <= 94) {
            m.attackHasHit = true;
            if (this.isPlayerInvulnerable()) {
              this.handlePlayerIframeDodgeFeedback();
            } else if (this.parryWindowTimerMs > 0) {
              this.executePerfectParryOnMinion(m);
            } else {
              this.applyDirectDamageToPlayer(m.def.atk, 0.9, false);
            }
          }
          if (m.stateTimerMs <= 0 && m.aiState === 'attack') {
            body.setVelocity(0, 0);
            m.aiState = 'recover';
            m.stateTimerMs = 480;
          }
          break;
        }
        case 'recover': {
          body.setVelocity(0, 0);
          m.stateTimerMs -= delta;
          if (m.stateTimerMs <= 0) {
            m.aiState = 'chase';
            m.attackCooldownMs = 850;
          }
          break;
        }
      }

      this.drawMinionBar(m);
    }
  }

  private applyPlayerHitToMinion(minion: MinionEntity, attack: ActivePlayerAttack): void {
    const isExposed = minion.exposedTimerMs > 0;
    const isStaggered = minion.staggerTimerMs > 0;

    const result = calculateDamage({
      attackerAtk: this.playerStats.atk,
      attackerStr: DEFAULT_PLAYER_ATTRIBUTES.str,
      attackerCritRate: this.playerStats.critRate + (attack.extraCritRate ?? 0),
      attackerCritMult: this.playerStats.critMult,
      motionValue: attack.motionValue,
      skillPowerBonus: attack.isSwordSkill ? this.skillBonuses.skillDamagePercent : 0,
      basePoiseDamage: attack.basePoiseDamage,
      poiseDamageMultiplier: 1 + this.skillBonuses.poiseDamagePercent,
      targetDef: minion.def.def,
      armorPenPercent: this.skillBonuses.armorPenPercent + (attack.extraArmorPen ?? 0),
      targetCurrentPoise: minion.poise,
      isExposed,
      exposeMultiplier: EXPOSED_MULTIPLIER + this.skillBonuses.exposeMultBonus,
      isStaggered,
    });

    minion.hp = Math.max(0, minion.hp - result.finalDamage);
    minion.poise = Math.max(0, minion.poise - result.poiseDamage);
    if (attack.spGainOnHit > 0) {
      this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + attack.spGainOnHit);
    }

    this.comboCount += 1;
    this.comboDecayTimerMs = 3400;
    if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;

    this.spawnFloatingText(
      minion.bodyObj.x,
      minion.bodyObj.y - 26,
      `${result.finalDamage}`,
      isExposed ? '#22d3ee' : result.isCrit ? '#fde047' : '#f8fafc',
      isExposed || result.isCrit ? 22 : 17
    );

    if (minion.hp <= 0) {
      this.killMinion(minion);
    } else if (result.poiseBroken) {
      minion.aiState = 'staggered';
      minion.staggerTimerMs = STAGGER_DURATION_MS;
      minion.telegraphGfx.clear();
    }
  }

  private killMinion(minion: MinionEntity): void {
    minion.aiState = 'dead';
    minion.telegraphGfx.clear();
    minion.barGfx.clear();
    minion.visual.setVisible(false);
    minion.bodyObj.disableBody(true, true);
    this.hitstopTimerMs = Math.max(this.hitstopTimerMs, HITSTOP_KILL_MS);
    this.spawnDeathShatterVfx(minion.bodyObj.x, minion.bodyObj.y, 0x38bdf8, 1.0);
  }

  private executePerfectParryOnMinion(minion: MinionEntity): void {
    this.parriesLanded += 1;
    this.parryWindowTimerMs = 0;
    const spGain = SP_GAIN_PERFECT_PARRY + this.skillBonuses.parrySpBonus;
    this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spGain);

    minion.poise = 0;
    minion.aiState = 'exposed';
    minion.exposedTimerMs = EXPOSED_DURATION_MS + this.skillBonuses.exposeDurationBonusMs;
    minion.telegraphGfx.clear();

    this.hitstopTimerMs = HITSTOP_PARRY_MS;
    this.cameras.main.shake(150, 0.008);
    this.spawnParrySparkVfx(
      (this.playerBody.x + minion.bodyObj.x) / 2,
      (this.playerBody.y + minion.bodyObj.y) / 2
    );
    this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 44, `PARRY! +${spGain} SP`, '#fef08a', 17);
    eventBus.emit('combat:parry-flash', { spGained: spGain, targetName: minion.def.name });
  }

  // --- Dano & Parry do Jogador contra Varkul ---
  private applyBossHitToPlayer(
    bossAtk: number,
    motionValue: number,
    isUnblockable: boolean,
    attackLabel: string
  ): void {
    if (this.playerState === 'dead' || this.combatEnded) return;

    if (this.isPlayerInvulnerable()) {
      this.handlePlayerIframeDodgeFeedback();
      return;
    }

    // Parry Perfeito contra ataques âmbar de Varkul!
    if (this.parryWindowTimerMs > 0 && !isUnblockable) {
      this.executePerfectParryOnBoss(attackLabel);
      return;
    }

    this.applyDirectDamageToPlayer(bossAtk, motionValue, isUnblockable);
  }

  private handlePlayerIframeDodgeFeedback(): void {
    if (this.playerState === 'dodge' && this.skillBonuses.evasiveFocusSpGain > 0) {
      this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + this.skillBonuses.evasiveFocusSpGain);
      this.evasiveFocusTimerMs = 2000;
      this.spawnFloatingText(
        this.playerBody.x,
        this.playerBody.y - 36,
        `REFLEXO! +${this.skillBonuses.evasiveFocusSpGain} SP`,
        '#38bdf8',
        14
      );
    } else {
      this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 36, 'ESQUIVA!', '#7dd3fc', 14);
    }
  }

  private executePerfectParryOnBoss(targetLabel: string): void {
    const boss = this.boss;
    this.parriesLanded += 1;
    this.parryWindowTimerMs = 0;

    const spGain = SP_GAIN_PERFECT_PARRY + this.skillBonuses.parrySpBonus;
    this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spGain);
    if (this.skillBonuses.parryStaminaRecover > 0) {
      this.playerStamina = Math.min(
        this.playerStats.maxStamina,
        this.playerStamina + this.skillBonuses.parryStaminaRecover
      );
    }

    // Aplica 60% de dano de Poise no Chefe e estado Exposto (2.2x) (GDD 3.3)
    boss.poise = Math.max(0, boss.poise - Math.floor(boss.maxPoise * 0.6));
    boss.aiState = 'exposed';
    boss.exposedTimerMs = EXPOSED_DURATION_MS + this.skillBonuses.exposeDurationBonusMs;
    boss.staggerTimerMs = 0;
    this.clearBossTelegraph();
    const bBody = boss.bodyObj.body as Phaser.Physics.Arcade.Body;
    bBody.setVelocity(0, 0);

    this.hitstopTimerMs = HITSTOP_PARRY_MS;
    this.cameras.main.shake(190, 0.01);

    const midX = (this.playerBody.x + boss.bodyObj.x) / 2;
    const midY = (this.playerBody.y + boss.bodyObj.y) / 2;
    this.spawnParrySparkVfx(midX, midY);

    this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 44, `PARRY PERFEITO! +${spGain} SP`, '#fef08a', 18);
    eventBus.emit('combat:parry-flash', {
      spGained: spGain,
      targetName: targetLabel,
    });
  }

  private applyDirectDamageToPlayer(attackerAtk: number, motionValue: number, isUnblockable: boolean): void {
    const isBlocking = this.isGuardHeld && !isUnblockable && this.playerState === 'idle';
    const isGuardBroken = this.playerState === 'guard_break';
    const isOutnumbered = this.countNearbyHostiles(140) >= 2;
    const effectiveDef = Math.floor(
      this.playerStats.def * (1 + (isOutnumbered ? this.skillBonuses.multiEnemyDefBonus : 0))
    );
    const effectiveBlockMult = Math.max(
      0.15,
      BLOCK_DAMAGE_MULTIPLIER - this.skillBonuses.blockMitigationBonus
    );

    const result = calculateDamage({
      attackerAtk,
      motionValue,
      basePoiseDamage: isUnblockable ? 45 : 26,
      targetDef: effectiveDef,
      targetCurrentPoise: this.playerPoise,
      isBlocking,
      blockDamageMultiplier: effectiveBlockMult,
      isParried: false,
      isGuardBroken,
      isUnblockable,
    });

    if (result.isBlocked) {
      const staminaCost = computeBlockStaminaCost(attackerAtk, DEFAULT_PLAYER_ATTRIBUTES.res);
      this.spendStamina(staminaCost);
      if (this.playerStamina <= 0) {
        this.isGuardHeld = false;
        this.playerState = 'guard_break';
        this.playerStateTimerMs = GUARD_BREAK_DURATION_MS;
        this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 46, 'GUARD BREAK!', '#ef4444', 16);
      }
    }

    this.playerHp = Math.max(0, this.playerHp - result.finalDamage);
    this.comboCount = 0;

    const textColor = result.isBlocked ? '#93c5fd' : '#f87171';
    const textLabel = result.isBlocked ? `${result.finalDamage} (BLOQ)` : `-${result.finalDamage}`;
    this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 30, textLabel, textColor, result.isBlocked ? 15 : 21);

    this.cameras.main.shake(result.isBlocked ? 100 : 210, result.isBlocked ? 0.0045 : 0.011);

    if (this.playerHp <= 0) {
      if (this.skillBonuses.ironWillEnabled && !this.ironWillUsed) {
        this.ironWillUsed = true;
        this.playerHp = 1;
        this.ironWillInvulnTimerMs = 1000;
        this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 52, 'VONTADE DE SOBREVIVER! (1 HP)', '#facc15', 15);
        eventBus.emit('ui:notification', {
          message: 'VONTADE DE SOBREVIVER ATIVADA! 1s DE INVULNERABILIDADE',
          tone: 'warning',
        });
        return;
      }
      this.handlePlayerDeath();
    }
  }

  // --- Morte Cinematográfica de Varkul & Derrota do Jogador ---
  private handleBossDeath(): void {
    const boss = this.boss;
    boss.aiState = 'dead';
    boss.hp = 0;
    boss.invulnerable = true;
    this.combatEnded = true;
    this.clearBossTelegraph();
    boss.auraGfx.clear();
    boss.statusLabel.setVisible(false);

    // Limpa projéteis e estilhaça sentinelas restantes
    for (const proj of this.projectiles) {
      proj.alive = false;
      proj.visual.destroy();
    }
    this.projectiles = [];
    for (const m of this.minions) {
      if (m.aiState !== 'dead') {
        this.killMinion(m);
      }
    }

    // Hitstop dramático de 280ms + Flash + Shake
    this.hitstopTimerMs = 280;
    this.cameras.main.shake(520, 0.016);
    this.cameras.main.flash(360, 224, 242, 254);

    const bx = boss.bodyObj.x;
    const by = boss.bodyObj.y;
    boss.visual.setVisible(false);
    boss.bodyObj.disableBody(true, true);

    // Múltiplas ondas de estilhaçamento poligonal luminoso estilo SAO
    this.spawnDeathShatterVfx(bx, by, 0x38bdf8, 1.85);
    this.time.delayedCall(240, () => {
      this.spawnDeathShatterVfx(bx - 24, by - 16, 0xfacc15, 1.55);
      this.spawnDeathShatterVfx(bx + 26, by + 14, 0xa855f7, 1.55);
    });
    this.time.delayedCall(480, () => {
      this.spawnDeathShatterVfx(bx, by, 0xe0f2fe, 2.1);
      this.igniteAscensionPortal();
    });

    // Recompensa: +3 Pontos de Habilidade, Bestiário, 600 Col, 2x Fragmento de Cobalto e Last Attack Bonus (equip-coat-of-midnight)
    gameSession.recordBossDefeat(boss.def.id, 600, boss.def.lastAttackBonusItemId || 'equip-coat-of-midnight', [
      { itemId: 'mat-cobalt-shard', qty: 2 },
    ]);
    playerBuildStore.addPoints(3);
    eventBus.emit('ui:notification', {
      message: 'LAST ATTACK BONUS: MANTO DA MEIA-NOITE • +600 COL • +3 PONTOS DE HABILIDADE!',
      tone: 'loot',
    });

    this.emitHudState();
    this.emitBossHudState();

    this.time.delayedCall(920, () => {
      this.bossHud?.showVictory({
        bossName: boss.def.name,
        bossTitle: boss.def.title,
        lastAttackBonusName: 'Manto da Meia-Noite (Épico)',
        lastAttackBonusStats: 'DEF +24 • ATK +8 • Adicionado ao Inventário [I]',
        skillPointsAwarded: 3,
        colReward: 600,
        expReward: 450,
        elapsedMs: this.combatElapsedMs,
        parriesLanded: this.parriesLanded,
        maxCombo: this.maxCombo,
        pillarsBroken: this.pillarsBrokenCount,
      });
    });
  }

  private handlePlayerDeath(): void {
    this.playerState = 'dead';
    this.combatEnded = true;
    this.playerVisual.setVisible(false);
    this.playerAuraGfx.clear();
    this.spawnDeathShatterVfx(this.playerBody.x, this.playerBody.y, 0x38bdf8, 1.2);

    const deathOutcome = gameSession.handlePlayerDeath();
    if (deathOutcome.isHardcorePermadeath) {
      eventBus.emit('ui:notification', {
        message: 'AINCRAD HARDCORE — PERMADEATH! SEU PERSONAGEM FOI PERDIDO PARA SEMPRE.',
        tone: 'danger',
      });
    } else {
      eventBus.emit('ui:notification', {
        message: `LETHAL STANDARD — VOCÊ PERDEU ${deathOutcome.lostCol} COL (35%).`,
        tone: 'warning',
      });
    }

    this.emitHudState();
    this.emitBossHudState();

    this.time.delayedCall(520, () => {
      this.bossHud?.showDefeat({
        bossName: this.boss.def.name,
        phaseReached: this.boss.currentPhase,
        bossRemainingHp: Math.ceil(this.boss.hp),
        bossMaxHp: this.boss.maxHp,
        elapsedMs: this.combatElapsedMs,
        parriesLanded: this.parriesLanded,
      });
    });
  }

  // --- Visuais, Auras & VFX ---
  private drawPlayerAura(): void {
    const g = this.playerAuraGfx;
    g.clear();
    if (this.playerState === 'dead') return;

    const x = this.playerBody.x;
    const y = this.playerBody.y;

    if (this.parryWindowTimerMs > 0) {
      g.lineStyle(3, 0xfef08a, 0.95);
      g.strokeCircle(x, y, 28);
      g.lineStyle(2, 0x38bdf8, 0.7);
      g.strokeCircle(x, y, 33);
    } else if (this.isGuardHeld && this.playerState === 'idle') {
      g.lineStyle(3, 0x38bdf8, 0.8);
      g.beginPath();
      g.arc(x, y, 26, this.playerAimAngle - 1.15, this.playerAimAngle + 1.15, false);
      g.strokePath();
    } else if (
      (this.playerState === 'skill_startup' || this.playerState === 'skill_active') &&
      this.currentAttack
    ) {
      g.fillStyle(this.currentAttack.auraColor, 0.22);
      g.fillCircle(x, y, 30);
      g.lineStyle(2.5, this.currentAttack.auraColor, 0.95);
      g.strokeCircle(x, y, 30);
    } else if (this.playerState === 'post_motion_lock') {
      g.lineStyle(2, 0xfacc15, 0.6);
      g.strokeCircle(x, y, 24);
    } else if (this.playerState === 'guard_break') {
      g.lineStyle(2.5, 0xef4444, 0.9);
      g.strokeCircle(x, y, 27);
    }
  }

  private drawBossAura(): void {
    const boss = this.boss;
    const g = boss.auraGfx;
    g.clear();
    if (boss.aiState === 'dead') return;

    const x = boss.bodyObj.x;
    const y = boss.bodyObj.y;

    if (boss.aiState === 'defensive_stance') {
      g.lineStyle(4, 0x60a5fa, 0.92);
      g.beginPath();
      g.arc(x, y, 44, boss.aimAngle - 1.25, boss.aimAngle + 1.25, false);
      g.strokePath();
    } else if (boss.aiState === 'exposed') {
      g.lineStyle(3.5, 0x22d3ee, 0.95);
      g.strokeCircle(x, y, 46);
    } else if (boss.currentPhase === 2) {
      g.lineStyle(2.5, 0x38bdf8, 0.45);
      g.strokeCircle(x, y, 46);
    } else if (boss.currentPhase === 3) {
      g.fillStyle(0xef4444, 0.14);
      g.fillCircle(x, y, 50);
      g.lineStyle(3, 0xef4444, 0.78);
      g.strokeCircle(x, y, 50);
    }
  }

  private drawMinionBar(minion: MinionEntity): void {
    const g = minion.barGfx;
    g.clear();
    if (minion.aiState === 'dead') return;
    const x = minion.bodyObj.x;
    const y = minion.bodyObj.y - 32;
    const w = 44;
    g.fillStyle(0x020617, 0.85);
    g.fillRect(x - w / 2 - 1, y - 1, w + 2, 6);
    const ratio = Phaser.Math.Clamp(minion.hp / minion.maxHp, 0, 1);
    g.fillStyle(ratio > 0.5 ? 0x22c55e : ratio > 0.25 ? 0xeab308 : 0xef4444, 1);
    g.fillRect(x - w / 2, y, w * ratio, 4);
  }

  private syncVisuals(): void {
    this.playerVisual.setPosition(this.playerBody.x, this.playerBody.y);
    if (this.playerUsesSprite && this.playerVisual instanceof Phaser.GameObjects.Sprite) {
      this.playerVisual.setFlipX(Math.cos(this.playerAimAngle) < 0);
      this.playerVisual.setAlpha(this.isPlayerInvulnerable() ? 0.55 : 1);
    } else {
      this.playerVisual.setAlpha(this.isPlayerInvulnerable() ? 0.55 : 1);
      if (this.playerFallbackSword) {
        const swingOffset =
          this.playerState === 'attack_active' || this.playerState === 'skill_active' ? 1.15 : -0.35;
        this.playerFallbackSword.setRotation(this.playerAimAngle + swingOffset);
      }
    }

    if (this.boss.aiState !== 'dead') {
      this.boss.visual.setPosition(this.boss.bodyObj.x, this.boss.bodyObj.y);
      if (this.boss.usesSprite && this.boss.visual instanceof Phaser.GameObjects.Sprite) {
        this.boss.visual.setFlipX(Math.cos(this.boss.aimAngle) < 0);
      }
    }

    for (const m of this.minions) {
      if (m.aiState === 'dead') continue;
      m.visual.setPosition(m.bodyObj.x, m.bodyObj.y);
      if (m.usesSprite && m.visual instanceof Phaser.GameObjects.Sprite) {
        m.visual.setFlipX(Math.cos(m.aimAngle) < 0);
      }
    }
  }

  private playPlayerSpriteAnim(assetId: string, loopOnly: boolean): void {
    if (!this.playerUsesSprite || !(this.playerVisual instanceof Phaser.GameObjects.Sprite)) return;
    if (!this.textures.exists(assetId)) return;
    const animKey = `${assetId}:loop`;
    if (this.anims.exists(animKey)) {
      if (!loopOnly || this.playerVisual.anims.currentAnim?.key !== animKey) {
        this.playerVisual.play(animKey, true);
      }
    }
  }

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

    const g = this.add.graphics().setDepth(13);
    const halfArc = emphasized ? 1.3 : 1.0;
    g.lineStyle(emphasized ? 10 : 6, color, 0.95);
    g.beginPath();
    g.arc(x, y, range * 0.78, angle - halfArc, angle + halfArc, false);
    g.strokePath();
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: emphasized ? 210 : 140,
      onComplete: () => g.destroy(),
    });
  }

  private spawnBossSlashArc(x: number, y: number, angle: number, range: number, color: number): void {
    const g = this.add.graphics().setDepth(13);
    g.lineStyle(12, color, 0.92);
    g.beginPath();
    g.arc(x, y, range * 0.8, angle - 1.2, angle + 1.2, false);
    g.strokePath();
    g.lineStyle(4, 0xffffff, 0.95);
    g.beginPath();
    g.arc(x, y, range * 0.86, angle - 1.0, angle + 1.0, false);
    g.strokePath();
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 210,
      onComplete: () => g.destroy(),
    });
  }

  private spawnCrimsonSlamVfx(x: number, y: number, radius: number): void {
    if (this.textures.exists('vfx-sword-skill-crimson')) {
      const fx = this.add.sprite(x, y, 'vfx-sword-skill-crimson').setDepth(14).setScale(2.1);
      if (this.anims.exists('vfx-sword-skill-crimson:loop')) {
        fx.play('vfx-sword-skill-crimson:loop');
      }
      this.time.delayedCall(340, () => fx.destroy());
    }
    const ring = this.add.circle(x, y, 22, 0xef4444, 0.32).setStrokeStyle(5, 0xfef08a, 1).setDepth(14);
    this.tweens.add({
      targets: ring,
      scale: radius / 22,
      alpha: 0,
      duration: 340,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  private spawnCrimsonWhirlwindVfx(x: number, y: number, radius: number): void {
    if (this.textures.exists('vfx-sword-skill-crimson')) {
      const fx = this.add.sprite(x, y, 'vfx-sword-skill-crimson').setDepth(14).setScale(2.2);
      if (this.anims.exists('vfx-sword-skill-crimson:loop')) {
        fx.play('vfx-sword-skill-crimson:loop');
      }
      this.time.delayedCall(360, () => fx.destroy());
    }
    const g = this.add.graphics().setDepth(14);
    g.lineStyle(12, 0xef4444, 0.92);
    g.strokeCircle(x, y, radius * 0.86);
    g.lineStyle(4, 0xfef08a, 0.95);
    g.strokeCircle(x, y, radius * 0.94);
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 280,
      onComplete: () => g.destroy(),
    });
  }

  private spawnSkillActivationRing(x: number, y: number, color: number): void {
    const ring = this.add.circle(x, y, 14, color, 0.14).setStrokeStyle(3, color, 1).setDepth(14);
    this.tweens.add({
      targets: ring,
      scale: 3.2,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  private spawnSonicLeapExplosion(x: number, y: number): void {
    const outer = this.add.circle(x, y, 22, 0xfacc15, 0.25).setStrokeStyle(4, 0x22d3ee, 1).setDepth(14);
    this.tweens.add({
      targets: outer,
      scale: 5.5,
      alpha: 0,
      duration: 260,
      ease: 'Expo.easeOut',
      onComplete: () => outer.destroy(),
    });
  }

  private spawnParrySparkVfx(x: number, y: number): void {
    if (this.textures.exists('vfx-parry-spark')) {
      const fx = this.add.sprite(x, y, 'vfx-parry-spark').setDepth(16).setScale(1.7);
      if (this.anims.exists('vfx-parry-spark:loop')) {
        fx.play('vfx-parry-spark:loop');
      }
      this.time.delayedCall(260, () => fx.destroy());
    }

    const flash = this.add.circle(x, y, 12, 0xfef08a, 0.95).setDepth(16);
    this.tweens.add({
      targets: flash,
      scale: 4.4,
      alpha: 0,
      duration: 220,
      onComplete: () => flash.destroy(),
    });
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

  private spawnDeathShatterVfx(x: number, y: number, primaryColor: number, scale: number): void {
    if (this.textures.exists('vfx-death-shatter')) {
      const fx = this.add.sprite(x, y, 'vfx-death-shatter').setDepth(17).setScale(scale);
      if (this.anims.exists('vfx-death-shatter:loop')) {
        fx.play('vfx-death-shatter:loop');
      }
      this.time.delayedCall(520, () => fx.destroy());
    }
    this.spawnPolygonalShatter(x, y, primaryColor, Math.round(18 * scale));
  }

  private spawnPolygonalShatter(x: number, y: number, primaryColor: number, shardCount: number): void {
    for (let i = 0; i < shardCount; i++) {
      const angle = (Math.PI * 2 * i) / shardCount + (Math.random() - 0.5) * 0.4;
      const dist = 46 + Math.random() * 96;
      const size = 6 + Math.random() * 10;
      const color = i % 3 === 0 ? 0xf8fafc : primaryColor;
      const shard = this.add
        .triangle(x, y, 0, -size, size * 0.85, size, -size * 0.85, size, color, 0.94)
        .setDepth(17);

      this.tweens.add({
        targets: shard,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist - 22,
        angle: (Math.random() - 0.5) * 540,
        scale: 0.12,
        alpha: 0,
        duration: 500 + Math.random() * 280,
        ease: 'Cubic.easeOut',
        onComplete: () => shard.destroy(),
      });
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, fontSize: number): void {
    const jitterX = (Math.random() - 0.5) * 22;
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
      y: y - 36,
      alpha: 0,
      duration: 650,
      ease: 'Cubic.easeOut',
      onComplete: () => txt.destroy(),
    });
  }

  // --- Atualização dos HUDs ---
  private emitHudState(): void {
    const aliveMinions = this.minions.filter((m) => m.aiState !== 'dead').length;
    const bossAlive = this.boss.aiState !== 'dead' ? 1 : 0;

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
      enemiesRemaining: bossAlive + aliveMinions,
      totalEnemies: 1 + this.minions.length,
      isGuardBroken: this.playerState === 'guard_break',
      isPostMotionLock: this.playerState === 'post_motion_lock',
      isBlocking: this.isGuardHeld && this.playerState === 'idle',
    });

    const skillsPayload: SkillSlotHudState[] = this.equippedSkills.map((skill) => ({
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

  private emitBossHudState(): void {
    const boss = this.boss;
    const activePhaseDef = boss.def.phases[boss.currentPhase - 1];
    const nextPhaseDef = boss.def.phases[boss.currentPhase];

    let statusTag: BossHudStatePayload['statusTag'] = 'none';
    if (boss.invulnerable && boss.aiState !== 'dead') {
      statusTag = 'invulnerable';
    } else if (boss.exposedTimerMs > 0) {
      statusTag = 'exposed';
    } else if (boss.staggerTimerMs > 0) {
      statusTag = 'staggered';
    } else if (boss.aiState === 'defensive_stance') {
      statusTag = 'guarding';
    }

    this.bossHud?.updateBossState({
      name: boss.def.name,
      title: boss.def.title,
      floor: boss.def.floor,
      hp: boss.hp,
      maxHp: boss.maxHp,
      barHpValue: boss.barHpValue,
      totalBars: boss.def.totalBars,
      currentPhase: boss.currentPhase,
      activeBarColor: activePhaseDef?.barColor ?? '#ef4444',
      nextBarColor: nextPhaseDef?.barColor ?? null,
      poise: boss.poise,
      maxPoise: boss.maxPoise,
      statusTag,
    });
  }
}
