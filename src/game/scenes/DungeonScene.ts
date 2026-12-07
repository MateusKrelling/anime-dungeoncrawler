import Phaser from 'phaser';
import enemiesJson from '@/data/enemies.json';
import floorsJson from '@/data/floors.json';
import loreJson from '@/data/lore.json';
import type { DerivedStats } from '@/types/combat';
import type { DungeonZone, FloorDefinition, LoreTrigger, ShortcutGate, TrapPlacement } from '@/types/dungeon';
import type { EnemyDefinition } from '@/types/entities';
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
import { DialogOverlay, type DialogContent, type DialogKind } from '@/game/ui/DialogOverlay';
import { skillTreeOverlay } from '@/game/ui/SkillTreeOverlay';
import { rpgMenuOverlay } from '@/game/ui/RpgMenuOverlay';

// --- Dimensões do Andar 1 ---
const WORLD_WIDTH = 3200;
const WORLD_HEIGHT = 2400;
const WALL_THICKNESS = 64;
const TOWN_SPAWN_X = 480;
const TOWN_SPAWN_Y = 1940;
const FOUNTAIN_X = 480;
const FOUNTAIN_Y = 1780;
const FOUNTAIN_HEAL_RADIUS = 170;
const BOSS_PORTAL_X = 2960;
const BOSS_PORTAL_Y = 2048;

const DUNGEON_UI_STYLE_ID = 'aethelgard-dungeon-ui-styles';

interface EnemiesDataFile {
  schemaVersion: number;
  enemies: EnemyDefinition[];
}

interface FloorsDataFile {
  schemaVersion: number;
  floors: FloorDefinition[];
}

interface LoreEntry {
  id: string;
  kind: DialogKind;
  name: string;
  title: string;
  zoneId: string;
  lines: string[];
  footer?: string;
}

interface LoreDataFile {
  schemaVersion: number;
  entries: LoreEntry[];
}

interface WallRectSpec {
  x: number;
  y: number;
  w: number;
  h: number;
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
  hitWallIds: Set<string>;
  isAoeBurst?: boolean;
  extraArmorPen?: number;
  extraCritRate?: number;
  extraDamageBonus?: number;
}

type EnemyAiState =
  | 'idle'
  | 'chase'
  | 'strafe'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'staggered'
  | 'exposed'
  | 'dead';

interface DungeonEnemy {
  uid: number;
  def: EnemyDefinition;
  zoneId: string;
  spawnX: number;
  spawnY: number;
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
  bleedStacks: number;
  bleedDurationMs: number;
  bleedTickAccMs: number;
  telegraphGfx: Phaser.GameObjects.Graphics;
  barGfx: Phaser.GameObjects.Graphics;
  statusLabel: Phaser.GameObjects.Text;
}

type TrapCycleState = 'retracted' | 'warning' | 'triggered';

interface DungeonTrap {
  spec: TrapPlacement;
  zoneId: string;
  visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  usesSprite: boolean;
  glowGfx: Phaser.GameObjects.Graphics;
  state: TrapCycleState;
  timerMs: number;
  hitCooldownMs: number;
}

interface CrackedWallRuntime {
  id: string;
  secretZoneId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  destroyed: boolean;
  collider: Phaser.Physics.Arcade.Image;
  visual: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  hintGfx: Phaser.GameObjects.Graphics;
}

interface TreasureChestRuntime {
  id: string;
  x: number;
  y: number;
  colReward: number;
  skillPointsReward: number;
  rewardName: string;
  opened: boolean;
  visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  usesSprite: boolean;
  glowGfx: Phaser.GameObjects.Graphics;
}

interface ShortcutRuntime {
  spec: ShortcutGate;
  unlocked: boolean;
  gateCollider: Phaser.Physics.Arcade.Image;
  gateVisual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  usesSprite: boolean;
  leverVisual: Phaser.GameObjects.Container;
  leverHandle: Phaser.GameObjects.Rectangle;
}

interface NpcRuntime {
  id: string;
  name: string;
  title: string;
  x: number;
  y: number;
  visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
}

interface LorePickupRuntime {
  trigger: LoreTrigger;
  discovered: boolean;
  visual: Phaser.GameObjects.Image | Phaser.GameObjects.Container;
  glowGfx: Phaser.GameObjects.Graphics;
}

interface InteractableCandidate {
  id: string;
  x: number;
  y: number;
  prompt: string;
  onInteract: () => void;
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
    range: 108,
    arcHalfRad: Phaser.Math.DegToRad(70),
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
    range: 118,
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
    range: 165,
    arcHalfRad: Phaser.Math.DegToRad(52),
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
    range: 140,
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
    range: 116,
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
    range: 120,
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
    poiseDamage: 35,
    startupMs: 100,
    activeMs: 100,
    postMotionLockMs: 250,
    range: 135,
    arcHalfRad: Phaser.Math.DegToRad(40),
    dashSpeed: 540,
    isAoeBurst: false,
    extraCritRate: 0.25,
  },
];

const SKILL_SLOT_KEYS = ['Q', 'E', 'R', 'F'] as const;

const DUNGEON_UI_CSS = `
.sao-zone-banner {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 7px 22px;
  background: linear-gradient(135deg, rgba(10, 18, 36, 0.86), rgba(15, 23, 42, 0.72));
  border: 1px solid rgba(56, 189, 248, 0.55);
  border-top: 3px solid #38bdf8;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  transition: border-color 260ms ease, background 260ms ease;
}

.sao-zone-banner.safe {
  border-color: rgba(250, 204, 21, 0.7);
  border-top-color: #facc15;
  background: linear-gradient(135deg, rgba(28, 25, 16, 0.88), rgba(20, 28, 36, 0.78));
}

.sao-zone-kicker {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2.4px;
  text-transform: uppercase;
  color: #7dd3fc;
}

.sao-zone-banner.safe .sao-zone-kicker {
  color: #fde047;
}

.sao-zone-name {
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 1.2px;
  color: #f8fafc;
  text-transform: uppercase;
}

.sao-dungeon-meta {
  position: fixed;
  top: 74px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 19;
  pointer-events: none;
  display: flex;
  gap: 14px;
  padding: 4px 14px;
  background: rgba(7, 11, 20, 0.74);
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 3px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  color: #cbd5e1;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
}

.sao-dungeon-meta b {
  color: #facc15;
}

.sao-interact-pill {
  position: fixed;
  bottom: 118px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 22;
  pointer-events: none;
  display: none;
  align-items: center;
  gap: 10px;
  padding: 8px 18px;
  background: linear-gradient(135deg, rgba(10, 20, 42, 0.92), rgba(15, 23, 42, 0.86));
  border: 1px solid rgba(56, 189, 248, 0.78);
  border-left: 4px solid #22d3ee;
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.58), 0 0 18px rgba(34, 211, 238, 0.22);
  color: #f8fafc;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.7px;
}

.sao-interact-pill.visible {
  display: flex;
}

.sao-interact-key {
  padding: 2px 8px;
  background: rgba(34, 211, 238, 0.24);
  border: 1px solid #22d3ee;
  color: #e0f2fe;
  font-size: 12px;
  font-weight: 900;
}

.sao-death-overlay {
  position: fixed;
  inset: 0;
  z-index: 45;
  display: none;
  align-items: center;
  justify-content: center;
  background: radial-gradient(circle at 50% 45%, rgba(69, 10, 10, 0.58), rgba(4, 7, 15, 0.92));
  backdrop-filter: blur(6px);
  pointer-events: auto;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
}

.sao-death-overlay.visible {
  display: flex;
}

.sao-death-card {
  width: 500px;
  max-width: 92vw;
  background: linear-gradient(160deg, rgba(24, 12, 18, 0.96), rgba(9, 12, 22, 0.97));
  border: 1px solid rgba(239, 68, 68, 0.72);
  border-top: 4px solid #ef4444;
  padding: 28px 30px;
  text-align: center;
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.8);
  color: #f8fafc;
}

.sao-death-kicker {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 3px;
  color: #fca5a5;
  text-transform: uppercase;
  margin-bottom: 6px;
}

.sao-death-title {
  font-size: 36px;
  font-weight: 900;
  letter-spacing: 4px;
  color: #fecaca;
  text-shadow: 0 0 24px rgba(239, 68, 68, 0.85);
  margin-bottom: 10px;
}

.sao-death-desc {
  font-size: 14px;
  line-height: 1.55;
  color: #cbd5e1;
  margin-bottom: 22px;
}

.sao-death-btn {
  cursor: pointer;
  padding: 12px 24px;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  border: 1px solid #f87171;
  background: rgba(220, 38, 38, 0.28);
  color: #fef2f2;
  transition: background 140ms ease, box-shadow 140ms ease, transform 100ms ease;
}

.sao-death-btn:hover {
  background: rgba(239, 68, 68, 0.48);
  box-shadow: 0 0 22px rgba(239, 68, 68, 0.58);
  transform: translateY(-1px);
}
`;

export class DungeonScene extends Phaser.Scene {
  // Dados do andar
  private floorDef!: FloorDefinition;
  private enemyCatalog = new Map<string, EnemyDefinition>();
  private loreById = new Map<string, LoreEntry>();

  // Física e mundo
  private wallGroup!: Phaser.Physics.Arcade.StaticGroup;
  private enemies: DungeonEnemy[] = [];
  private enemyUidCounter = 1;
  private traps: DungeonTrap[] = [];
  private crackedWalls: CrackedWallRuntime[] = [];
  private chests: TreasureChestRuntime[] = [];
  private shortcuts: ShortcutRuntime[] = [];
  private npcs: NpcRuntime[] = [];
  private lorePickups: LorePickupRuntime[] = [];

  // Jogador
  private playerBody!: Phaser.Physics.Arcade.Image;
  private playerVisual!: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
  private playerUsesSprite = false;
  private playerAuraGfx!: Phaser.GameObjects.Graphics;
  private playerSlashGfx!: Phaser.GameObjects.Graphics;
  private playerStats!: DerivedStats;
  private skillBonuses!: AggregatedSkillBonuses;
  private activeSkills: SwordSkillConfig[] = [];
  private skillCooldowns = new Map<string, number>();

  private playerHp = 312;
  private playerStamina = 140;
  private playerSp = 124;
  private playerPoise = 65;
  private playerCol = 120;
  private playerState: PlayerActionState = 'idle';
  private playerStateTimerMs = 0;
  private facingAngle = -Math.PI / 2;
  private lightComboStep = 0;
  private comboResetTimerMs = 0;
  private activeAttack: ActivePlayerAttack | null = null;
  private dodgeElapsedMs = 0;
  private dodgeCooldownMs = 0;
  private dodgeDir = new Phaser.Math.Vector2(0, -1);
  private dodgeEvadedHit = false;
  private evasiveFocusBuffMs = 0;
  private ironWillUsed = false;
  private isBlocking = false;
  private parryWindowRemainingMs = 0;
  private staminaRegenDelayMs = 0;
  private hitstopMs = 0;
  private comboCounter = 0;
  private comboDecayMs = 0;
  private lastSkillIdUsed = '';

  // Zona, atmosfera & minimapa
  private currentZoneId = '';
  private inSafeTown = true;
  private atmosphereGfx!: Phaser.GameObjects.Graphics;
  private minimapGfx!: Phaser.GameObjects.Graphics;
  private minimapLabel!: Phaser.GameObjects.Text;
  private activeInteractable: InteractableCandidate | null = null;
  private discoveredLoreIds = new Set<string>();
  private fountainHealAccumMs = 0;
  private hudSyncTimerMs = 0;

  // Overlays & HUD
  private hud: CombatHud | null = null;
  private dialogOverlay: DialogOverlay | null = null;
  private zoneBannerEl: HTMLDivElement | null = null;
  private zoneKickerEl: HTMLDivElement | null = null;
  private zoneNameEl: HTMLDivElement | null = null;
  private metaBarEl: HTMLDivElement | null = null;
  private interactPillEl: HTMLDivElement | null = null;
  private interactTextEl: HTMLSpanElement | null = null;
  private deathOverlayEl: HTMLDivElement | null = null;
  private deathDescEl: HTMLDivElement | null = null;
  private unsubscribers: Array<() => void> = [];

  // Inputs
  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    J: Phaser.Input.Keyboard.Key;
    K: Phaser.Input.Keyboard.Key;
    L: Phaser.Input.Keyboard.Key;
    Q: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    F: Phaser.Input.Keyboard.Key;
    T: Phaser.Input.Keyboard.Key;
    I: Phaser.Input.Keyboard.Key;
    H: Phaser.Input.Keyboard.Key;
    C: Phaser.Input.Keyboard.Key;
    V: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    ENTER: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
  };
  private rightMouseDown = false;

  constructor() {
    super({ key: 'DungeonScene' });
  }

  create(): void {
    this.resetRuntimeCollections();
    this.loadDataFiles();

    // Configurar mundo e física
    this.physics.world.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.setBackgroundColor('#070b14');

    // Construir mapa denso do Andar 1
    this.buildFloorsAndZones();
    this.wallGroup = this.physics.add.staticGroup();
    this.buildWalls();
    this.buildTownPropsAndNpcs();
    this.buildDungeonTorches();
    this.buildShortcuts();
    this.buildSecretRooms();
    this.buildTraps();
    this.buildLorePickups();
    this.buildBossPortal();

    // Criar jogador na Praça da Fonte (Vila de Valbanna)
    this.recomputePlayerBuild(true);
    this.createPlayer();
    this.spawnAllDungeonEnemies();

    // Câmera suave seguindo o jogador
    this.cameras.main.startFollow(this.playerBody, true, 0.1, 0.1);

    // Vinheta atmosférica & Minimapa holográfico fixos na câmera
    this.createAtmosphereAndMinimap();

    // Montar HUD, SkillTreeOverlay, RpgMenuOverlay, DialogOverlay e elementos de exploração
    const activeSave = gameSession.getActiveSave();
    this.playerCol = activeSave.col;
    for (const lid of activeSave.discoveredLoreIds) {
      this.discoveredLoreIds.add(lid);
    }
    this.hud = new CombatHud();
    this.hud.mount();
    skillTreeOverlay.ensureMounted();
    rpgMenuOverlay.ensureMounted();
    this.dialogOverlay = new DialogOverlay();
    this.dialogOverlay.mount();
    this.mountDungeonDomOverlays();

    // Inputs & EventBus
    this.setupInputs();
    this.bindEvents();
    this.syncHudImmediate();
    this.updateZonePresence(true);

    eventBus.emit('ui:notification', {
      message: 'ANDAR 1 — VILA DE VALBANNA • PRESSIONE [F] PARA INTERAGIR',
      tone: 'info',
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanupScene());
  }

  private resetRuntimeCollections(): void {
    this.enemies = [];
    this.enemyUidCounter = 1;
    this.traps = [];
    this.crackedWalls = [];
    this.chests = [];
    this.shortcuts = [];
    this.npcs = [];
    this.lorePickups = [];
    this.skillCooldowns.clear();
    this.discoveredLoreIds.clear();
    this.activeInteractable = null;
    this.activeAttack = null;
    this.playerState = 'idle';
    this.playerStateTimerMs = 0;
    this.lightComboStep = 0;
    this.comboResetTimerMs = 0;
    this.comboCounter = 0;
    this.comboDecayMs = 0;
    this.hitstopMs = 0;
    this.ironWillUsed = false;
    this.rightMouseDown = false;
    this.currentZoneId = '';
    this.inSafeTown = true;
  }

  private loadDataFiles(): void {
    const enemiesFile = enemiesJson as EnemiesDataFile;
    this.enemyCatalog.clear();
    for (const enemy of enemiesFile.enemies) {
      this.enemyCatalog.set(enemy.id, enemy);
    }

    const floorsFile = floorsJson as FloorsDataFile;
    const firstFloor = floorsFile.floors[0];
    if (!firstFloor) {
      throw new Error('Floor 1 definition missing in src/data/floors.json');
    }
    this.floorDef = firstFloor;

    const loreFile = loreJson as LoreDataFile;
    this.loreById.clear();
    for (const entry of loreFile.entries) {
      this.loreById.set(entry.id, entry);
    }
  }

  // --- Construção do Cenário ---

  private buildFloorsAndZones(): void {
    const hasTownTile = this.textures.exists('tile-valbanna-town');
    const hasDungeonTile = this.textures.exists('tile-dungeon-stone');

    // Fundo escuro de vazio sob as paredes
    this.add.rectangle(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH, WORLD_HEIGHT, 0x090f1d).setDepth(0);

    for (const zone of this.floorDef.zones) {
      const { x, y, width, height } = zone.bounds;
      const isTown = zone.type === 'safe_town';

      if (isTown && hasTownTile) {
        this.add
          .tileSprite(x + width / 2, y + height / 2, width, height, 'tile-valbanna-town')
          .setDepth(1);
      } else if (!isTown && hasDungeonTile) {
        this.add
          .tileSprite(x + width / 2, y + height / 2, width, height, 'tile-dungeon-stone')
          .setDepth(1)
          .setTint(zone.isSecret ? 0xb7d5e5 : zone.type === 'boss_chamber' ? 0x94a3b8 : 0xdbeafe);
      } else {
        // Fallback procedural limpo
        const bgColor = isTown ? 0x4b5563 : zone.isSecret ? 0x1e293b : 0x1f2937;
        this.add.rectangle(x + width / 2, y + height / 2, width, height, bgColor).setDepth(1);
        const grid = this.add.graphics().setDepth(1.5);
        grid.lineStyle(1, isTown ? 0x94a3b8 : 0x334155, 0.25);
        for (let gx = x; gx <= x + width; gx += 64) {
          grid.lineBetween(gx, y, gx, y + height);
        }
        for (let gy = y; gy <= y + height; gy += 64) {
          grid.lineBetween(x, gy, x + width, gy);
        }
      }

      // Detalhe de borda verde / luz dourada na Vila de Valbanna
      if (isTown) {
        const townDeco = this.add.graphics().setDepth(2);
        townDeco.lineStyle(4, 0x4ade80, 0.35);
        townDeco.strokeRect(x + 12, y + 12, width - 24, height - 24);
        townDeco.fillStyle(0xfde68a, 0.08);
        townDeco.fillCircle(FOUNTAIN_X, FOUNTAIN_Y, FOUNTAIN_HEAL_RADIUS);
        townDeco.lineStyle(2, 0x38bdf8, 0.45);
        townDeco.strokeCircle(FOUNTAIN_X, FOUNTAIN_Y, FOUNTAIN_HEAL_RADIUS);
      }

      // Tapete azul-cobalto na Antecâmara do Trono levando ao Portão do Chefe
      if (zone.type === 'boss_chamber') {
        const carpet = this.add.graphics().setDepth(2);
        carpet.fillStyle(0x1d4ed8, 0.3);
        carpet.fillRect(1440, 1984, 1480, 128);
        carpet.lineStyle(2, 0x38bdf8, 0.55);
        carpet.strokeRect(1440, 1984, 1480, 128);
      }
    }

    // Pisos das passagens conectando zonas (para não haver faixa preta nas portas)
    const passages: WallRectSpec[] = [
      { x: 448, y: 1216, w: 128, h: 64 }, // Valbanna <-> Muralha Exterior
      { x: 1024, y: 576, w: 64, h: 128 }, // Muralha Exterior <-> Galeria
      { x: 1024, y: 1440, w: 64, h: 128 }, // Atalho 1: Galeria <-> Valbanna
      { x: 1536, y: 320, w: 128, h: 64 }, // Sala Secreta 1
      { x: 2112, y: 832, w: 64, h: 128 }, // Galeria <-> Cripta
      { x: 2624, y: 320, w: 128, h: 64 }, // Sala Secreta 2
      { x: 2624, y: 1664, w: 128, h: 64 }, // Cripta <-> Antecâmara
      { x: 1024, y: 1984, w: 64, h: 128 }, // Atalho 2: Antecâmara <-> Valbanna
    ];

    for (const p of passages) {
      if (hasDungeonTile) {
        this.add.tileSprite(p.x + p.w / 2, p.y + p.h / 2, p.w, p.h, 'tile-dungeon-stone').setDepth(1);
      } else {
        this.add.rectangle(p.x + p.w / 2, p.y + p.h / 2, p.w, p.h, 0x263245).setDepth(1);
      }
    }
  }

  private buildWalls(): void {
    const walls: WallRectSpec[] = [
      // Perímetro externo
      { x: 0, y: 0, w: WORLD_WIDTH, h: WALL_THICKNESS }, // Topo
      { x: 0, y: WORLD_HEIGHT - WALL_THICKNESS, w: WORLD_WIDTH, h: WALL_THICKNESS }, // Base
      { x: 0, y: 0, w: WALL_THICKNESS, h: WORLD_HEIGHT }, // Esquerda
      { x: WORLD_WIDTH - WALL_THICKNESS, y: 0, w: WALL_THICKNESS, h: WORLD_HEIGHT }, // Direita

      // Preenchimento sólido no topo noroeste (acima da Muralha Exterior y:64..192)
      { x: 64, y: 64, w: 1280, h: 128 },
      // Entre Secret Room 1 e borda oeste da Galeria (y:192..384)
      { x: 1024, y: 192, w: 320, h: 192 },
      // Entre Secret Room 1 e Secret Room 2 (x:1856..2432, y:64..384)
      { x: 1856, y: 64, w: 576, h: 320 },
      // Direita da Secret Room 2 (x:2944..3136, y:64..384)
      { x: 2944, y: 64, w: 192, h: 320 },

      // Parede entre Muralha Exterior e Vila de Valbanna (y:1216..1280, porta x:448..576)
      { x: 64, y: 1216, w: 384, h: 64 },
      { x: 576, y: 1216, w: 448, h: 64 },

      // Parede vertical x:1024..1088 (separa Oeste de Centro)
      // Portas: Muralha<->Galeria (y:576..704), Atalho 1 (y:1440..1568), Atalho 2 (y:1984..2112)
      { x: 1024, y: 192, w: 64, h: 384 },
      { x: 1024, y: 704, w: 64, h: 736 },
      { x: 1024, y: 1568, w: 64, h: 416 },
      { x: 1024, y: 2112, w: 64, h: 224 },

      // Parede norte da Galeria (separa de Secret Room 1, y:320..384, passagem secreta x:1536..1664)
      { x: 1344, y: 320, w: 192, h: 64 },
      { x: 1664, y: 320, w: 192, h: 64 },

      // Parede vertical x:2112..2176 (separa Galeria de Cripta, porta y:832..960)
      { x: 2112, y: 384, w: 64, h: 448 },
      { x: 2112, y: 960, w: 64, h: 704 },

      // Parede norte da Cripta (separa de Secret Room 2, y:320..384, passagem secreta x:2624..2752)
      { x: 2432, y: 320, w: 192, h: 64 },
      { x: 2752, y: 320, w: 192, h: 64 },

      // Parede horizontal y:1664..1728 (separa Galeria/Cripta da Antecâmara, porta x:2624..2752)
      { x: 1088, y: 1664, w: 1536, h: 64 },
      { x: 2752, y: 1664, w: 384, h: 64 },

      // Pilares táticos na Galeria e na Cripta (cobertura e leitura de espaço)
      { x: 1568, y: 1120, w: 64, h: 64 },
      { x: 2560, y: 768, w: 64, h: 64 },
      { x: 2816, y: 768, w: 64, h: 64 },
    ];

    const hasWallTex = this.textures.exists('tile-dungeon-wall');

    for (const wall of walls) {
      const cx = wall.x + wall.w / 2;
      const cy = wall.y + wall.h / 2;

      if (hasWallTex) {
        this.add.tileSprite(cx, cy, wall.w, wall.h, 'tile-dungeon-wall').setDepth(4);
      } else {
        const rect = this.add.rectangle(cx, cy, wall.w, wall.h, 0x1e293b).setDepth(4);
        rect.setStrokeStyle(2, 0x475569, 0.85);
      }

      const collider = this.wallGroup.create(cx, cy, '__DEFAULT') as Phaser.Physics.Arcade.Image;
      collider.setVisible(false);
      collider.setDisplaySize(wall.w, wall.h);
      collider.refreshBody();
    }
  }

  private buildTownPropsAndNpcs(): void {
    // Fonte da Praça de Valbanna
    if (this.textures.exists('prop-town-fountain')) {
      const fountain = this.add.sprite(FOUNTAIN_X, FOUNTAIN_Y, 'prop-town-fountain').setDepth(5);
      if (this.anims.exists('prop-town-fountain:loop')) {
        fountain.play('prop-town-fountain:loop');
      }
    } else {
      const gfx = this.add.graphics().setDepth(5);
      gfx.fillStyle(0x334155, 1);
      gfx.fillCircle(FOUNTAIN_X, FOUNTAIN_Y, 54);
      gfx.fillStyle(0x38bdf8, 0.85);
      gfx.fillCircle(FOUNTAIN_X, FOUNTAIN_Y, 40);
      gfx.lineStyle(3, 0xe0f2fe, 0.9);
      gfx.strokeCircle(FOUNTAIN_X, FOUNTAIN_Y, 22);
    }

    this.add
      .text(FOUNTAIN_X, FOUNTAIN_Y + 68, 'PRAÇA DA FONTE • REGENERAÇÃO', {
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#bae6fd',
        backgroundColor: 'rgba(7, 11, 20, 0.72)',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(12);

    // 3 NPCs interativos
    const npcConfigs: Array<{ id: string; asset: string; name: string; title: string; x: number; y: number; color: number }> = [
      { id: 'npc-blacksmith', asset: 'npc-blacksmith', name: 'Garrick', title: 'Ferreiro', x: 256, y: 1620, color: 0xf59e0b },
      { id: 'npc-crystal-merchant', asset: 'npc-crystal-merchant', name: 'Sera', title: 'Mercadora', x: 720, y: 1620, color: 0x38bdf8 },
      { id: 'npc-vanguard-scout', asset: 'npc-vanguard-scout', name: 'Kaelen', title: 'Batedor Vanguard', x: 720, y: 1980, color: 0x34d399 },
    ];

    for (const cfg of npcConfigs) {
      let visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
      if (this.textures.exists(cfg.asset)) {
        const sprite = this.add.sprite(cfg.x, cfg.y, cfg.asset).setDepth(6);
        if (this.anims.exists(`${cfg.asset}:loop`)) {
          sprite.play(`${cfg.asset}:loop`);
        }
        visual = sprite;
      } else {
        const cont = this.add.container(cfg.x, cfg.y).setDepth(6);
        const body = this.add.circle(0, 0, 18, cfg.color, 0.95);
        body.setStrokeStyle(2, 0xf8fafc, 0.9);
        cont.add(body);
        visual = cont;
      }

      this.add
        .text(cfg.x, cfg.y - 40, `${cfg.name} (${cfg.title})`, {
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#fef08a',
          backgroundColor: 'rgba(10, 18, 36, 0.8)',
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(12);

      this.npcs.push({
        id: cfg.id,
        name: cfg.name,
        title: cfg.title,
        x: cfg.x,
        y: cfg.y,
        visual,
      });
    }

    // Quadro de Rumores de Valbanna
    const boardX = 256;
    const boardY = 1980;
    const boardContainer = this.add.container(boardX, boardY).setDepth(6);
    const boardBg = this.add.rectangle(0, 0, 52, 40, 0x78350f, 1).setStrokeStyle(2, 0xf59e0b, 0.95);
    const note1 = this.add.rectangle(-10, -4, 12, 14, 0xfef3c7, 0.95);
    const note2 = this.add.rectangle(10, 2, 12, 14, 0xbae6fd, 0.95);
    boardContainer.add([boardBg, note1, note2]);

    this.add
      .text(boardX, boardY - 34, 'QUADRO DE RUMORES', {
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#6ee7b7',
        backgroundColor: 'rgba(10, 18, 36, 0.8)',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(12);
  }

  private buildDungeonTorches(): void {
    const torchCoords: Array<{ x: number; y: number }> = [
      // Entrada da Muralha
      { x: 416, y: 1292 },
      { x: 608, y: 1292 },
      { x: 416, y: 1196 },
      { x: 608, y: 1196 },
      // Muralha Exterior & Galeria
      { x: 1004, y: 540 },
      { x: 1108, y: 540 },
      { x: 1472, y: 396 },
      { x: 1728, y: 396 },
      // Cripta
      { x: 2196, y: 796 },
      { x: 2560, y: 396 },
      { x: 2816, y: 396 },
      // Antecâmara do Trono (corredor cerimonial)
      { x: 2560, y: 1748 },
      { x: 2816, y: 1748 },
      { x: 2400, y: 1920 },
      { x: 2400, y: 2176 },
      { x: 2740, y: 1920 },
      { x: 2740, y: 2176 },
      { x: 2880, y: 1940 },
      { x: 2880, y: 2156 },
    ];

    const hasTorch = this.textures.exists('prop-wall-torch');

    for (const pos of torchCoords) {
      const halo = this.add.circle(pos.x, pos.y, 64, 0xf59e0b, 0.12).setDepth(3);
      this.tweens.add({
        targets: halo,
        alpha: { from: 0.08, to: 0.18 },
        scale: { from: 0.94, to: 1.08 },
        duration: 900 + Math.floor(Math.random() * 500),
        yoyo: true,
        repeat: -1,
      });

      if (hasTorch) {
        const sprite = this.add.sprite(pos.x, pos.y, 'prop-wall-torch').setDepth(7);
        if (this.anims.exists('prop-wall-torch:loop')) {
          sprite.play('prop-wall-torch:loop');
        }
      } else {
        this.add.circle(pos.x, pos.y, 7, 0xf59e0b, 0.95).setDepth(7);
      }
    }
  }

  private buildShortcuts(): void {
    const hasGate = this.textures.exists('prop-iron-gate');

    for (const spec of this.floorDef.shortcuts) {
      const gx = spec.gatePosition.x;
      const gy = spec.gatePosition.y;

      let gateVisual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
      if (hasGate) {
        gateVisual = this.add.sprite(gx, gy, 'prop-iron-gate', 0).setDepth(6);
      } else {
        const cont = this.add.container(gx, gy).setDepth(6);
        const frame = this.add.rectangle(0, 0, 56, 120, 0x334155, 0.95).setStrokeStyle(3, 0xf59e0b, 0.9);
        const bar1 = this.add.rectangle(-12, 0, 6, 112, 0x94a3b8, 0.9);
        const bar2 = this.add.rectangle(12, 0, 6, 112, 0x94a3b8, 0.9);
        cont.add([frame, bar1, bar2]);
        gateVisual = cont;
      }

      const gateCollider = this.wallGroup.create(gx, gy, '__DEFAULT') as Phaser.Physics.Arcade.Image;
      gateCollider.setVisible(false);
      gateCollider.setDisplaySize(64, 128);
      gateCollider.refreshBody();

      // Alavanca próxima ao portão
      const lx = spec.leverPosition.x;
      const ly = spec.leverPosition.y;
      const leverVisual = this.add.container(lx, ly).setDepth(6);
      const base = this.add.rectangle(0, 8, 28, 16, 0x475569, 1).setStrokeStyle(2, 0x94a3b8, 0.9);
      const handle = this.add.rectangle(-6, -6, 6, 26, 0xf59e0b, 1).setAngle(-26);
      leverVisual.add([base, handle]);

      this.add
        .text(lx, ly - 30, 'ALAVANCA DE ATALHO', {
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fde68a',
          backgroundColor: 'rgba(10, 18, 36, 0.78)',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(12);

      this.shortcuts.push({
        spec,
        unlocked: !spec.initiallyLocked,
        gateCollider,
        gateVisual,
        usesSprite: hasGate,
        leverVisual,
        leverHandle: handle,
      });
    }
  }

  private buildSecretRooms(): void {
    const hasCracked = this.textures.exists('prop-cracked-wall');
    const hasChest = this.textures.exists('prop-treasure-chest');

    const secretConfigs = [
      {
        wallId: 'cracked-wall-01',
        secretZoneId: 'zone-secret-01',
        wallX: 1600,
        wallY: 352,
        chestId: 'chest-secret-01',
        chestX: 1600,
        chestY: 184,
        colReward: 150,
        skillPointsReward: 1,
        rewardName: 'Baú Selado da Galeria',
      },
      {
        wallId: 'cracked-wall-02',
        secretZoneId: 'zone-secret-02',
        wallX: 2688,
        wallY: 352,
        chestId: 'chest-secret-02',
        chestX: 2688,
        chestY: 184,
        colReward: 200,
        skillPointsReward: 1,
        rewardName: 'Relicário do Santuário da Lâmina',
      },
    ];

    for (const cfg of secretConfigs) {
      let visual: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
      if (hasCracked) {
        visual = this.add.image(cfg.wallX, cfg.wallY, 'prop-cracked-wall').setDisplaySize(128, 64).setDepth(5);
      } else {
        visual = this.add
          .rectangle(cfg.wallX, cfg.wallY, 128, 64, 0x3b4252, 1)
          .setStrokeStyle(2, 0xf59e0b, 0.65)
          .setDepth(5);
      }

      const collider = this.wallGroup.create(cfg.wallX, cfg.wallY, '__DEFAULT') as Phaser.Physics.Arcade.Image;
      collider.setVisible(false);
      collider.setDisplaySize(128, 64);
      collider.refreshBody();

      const hintGfx = this.add.graphics().setDepth(8);

      this.crackedWalls.push({
        id: cfg.wallId,
        secretZoneId: cfg.secretZoneId,
        x: cfg.wallX,
        y: cfg.wallY,
        w: 128,
        h: 64,
        hp: 2,
        destroyed: false,
        collider,
        visual,
        hintGfx,
      });

      // Baú da sala secreta
      let chestVisual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
      if (hasChest) {
        chestVisual = this.add.sprite(cfg.chestX, cfg.chestY, 'prop-treasure-chest', 0).setDepth(6);
      } else {
        const cont = this.add.container(cfg.chestX, cfg.chestY).setDepth(6);
        const box = this.add.rectangle(0, 0, 44, 34, 0x92400e, 1).setStrokeStyle(2, 0xfacc15, 0.95);
        const clasp = this.add.rectangle(0, 0, 10, 12, 0x38bdf8, 1);
        cont.add([box, clasp]);
        chestVisual = cont;
      }

      const glowGfx = this.add.graphics().setDepth(5);
      glowGfx.fillStyle(0x38bdf8, 0.16);
      glowGfx.fillCircle(cfg.chestX, cfg.chestY, 34);

      this.chests.push({
        id: cfg.chestId,
        x: cfg.chestX,
        y: cfg.chestY,
        colReward: cfg.colReward,
        skillPointsReward: cfg.skillPointsReward,
        rewardName: cfg.rewardName,
        opened: false,
        visual: chestVisual,
        usesSprite: hasChest,
        glowGfx,
      });
    }
  }

  private buildTraps(): void {
    const hasSpikes = this.textures.exists('prop-floor-spikes');

    for (const zone of this.floorDef.zones) {
      for (const spec of zone.traps) {
        let visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
        if (hasSpikes) {
          visual = this.add.sprite(spec.x, spec.y, 'prop-floor-spikes', 0).setDepth(3);
        } else {
          const cont = this.add.container(spec.x, spec.y).setDepth(3);
          const plate = this.add.rectangle(0, 0, 56, 56, 0x1e293b, 0.95).setStrokeStyle(2, 0x64748b, 0.8);
          cont.add(plate);
          visual = cont;
        }

        const glowGfx = this.add.graphics().setDepth(4);

        this.traps.push({
          spec,
          zoneId: zone.id,
          visual,
          usesSprite: hasSpikes,
          glowGfx,
          state: 'retracted',
          timerMs: 1200 + Math.floor(Math.random() * 1400),
          hitCooldownMs: 0,
        });
      }
    }
  }

  private buildLorePickups(): void {
    const hasDiaryIcon = this.textures.exists('item-explorer-diary');

    for (const trigger of this.floorDef.loreTriggers) {
      const glowGfx = this.add.graphics().setDepth(5);
      glowGfx.fillStyle(0xfacc15, 0.22);
      glowGfx.fillCircle(trigger.x, trigger.y, 26);

      let visual: Phaser.GameObjects.Image | Phaser.GameObjects.Container;
      if (hasDiaryIcon) {
        visual = this.add.image(trigger.x, trigger.y, 'item-explorer-diary').setDisplaySize(34, 34).setDepth(6);
      } else {
        const cont = this.add.container(trigger.x, trigger.y).setDepth(6);
        const book = this.add.rectangle(0, 0, 24, 28, 0x92400e, 1).setStrokeStyle(2, 0xfde047, 0.95);
        cont.add(book);
        visual = cont;
      }

      this.tweens.add({
        targets: visual,
        y: trigger.y - 5,
        duration: 1100,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      this.lorePickups.push({
        trigger,
        discovered: false,
        visual,
        glowGfx,
      });
    }
  }

  private buildBossPortal(): void {
    const glow = this.add.circle(BOSS_PORTAL_X, BOSS_PORTAL_Y, 84, 0x22d3ee, 0.18).setDepth(4);
    this.tweens.add({
      targets: glow,
      scale: { from: 0.92, to: 1.12 },
      alpha: { from: 0.14, to: 0.28 },
      duration: 1300,
      yoyo: true,
      repeat: -1,
    });

    if (this.textures.exists('prop-boss-portal')) {
      const portal = this.add.sprite(BOSS_PORTAL_X, BOSS_PORTAL_Y, 'prop-boss-portal').setDepth(6);
      if (this.anims.exists('prop-boss-portal:loop')) {
        portal.play('prop-boss-portal:loop');
      }
    } else {
      const gfx = this.add.graphics().setDepth(6);
      gfx.fillStyle(0x1e3a8a, 0.95);
      gfx.fillRoundedRect(BOSS_PORTAL_X - 48, BOSS_PORTAL_Y - 64, 96, 128, 14);
      gfx.lineStyle(4, 0x38bdf8, 0.95);
      gfx.strokeRoundedRect(BOSS_PORTAL_X - 48, BOSS_PORTAL_Y - 64, 96, 128, 14);
    }

    this.add
      .text(BOSS_PORTAL_X, BOSS_PORTAL_Y - 78, 'PORTÃO DUPLO DE COBALTO • CHEFE DO ANDAR 1', {
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#38bdf8',
        backgroundColor: 'rgba(7, 11, 20, 0.85)',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(12);
  }

  // --- Jogador & Build ---

  private recomputePlayerBuild(fillVitals: boolean): void {
    this.skillBonuses = playerBuildStore.getBonuses();
    const eqBonuses = gameSession.getEquipmentBonuses();
    this.playerStats = computeDerivedStats(DEFAULT_PLAYER_ATTRIBUTES, {
      level: 1,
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

    if (fillVitals) {
      this.playerHp = this.playerStats.maxHp;
      this.playerStamina = this.playerStats.maxStamina;
      this.playerSp = this.playerStats.maxSp;
      this.playerPoise = this.playerStats.maxPoise;
    } else {
      this.playerHp = Math.min(this.playerHp, this.playerStats.maxHp);
      this.playerStamina = Math.min(this.playerStamina, this.playerStats.maxStamina);
      this.playerSp = Math.min(this.playerSp, this.playerStats.maxSp);
      this.playerPoise = Math.min(this.playerPoise, this.playerStats.maxPoise);
    }

    // Equipar até 4 Sword Skills desbloqueadas
    const unlockedActive = new Set(this.skillBonuses.unlockedActiveSkillIds);
    const chosen: SwordSkillConfig[] = [];
    for (const cfg of SWORD_SKILL_CATALOG) {
      if (unlockedActive.has(cfg.id) || cfg.id === 'skill-slant') {
        const key = SKILL_SLOT_KEYS[chosen.length];
        if (!key) break;
        chosen.push({ ...cfg, key });
      }
      if (chosen.length >= 4) break;
    }
    this.activeSkills = chosen;
  }

  private createPlayer(): void {
    this.playerBody = this.physics.add.image(TOWN_SPAWN_X, TOWN_SPAWN_Y, '__DEFAULT');
    this.playerBody.setVisible(false);
    this.playerBody.setCircle(16);
    this.playerBody.setCollideWorldBounds(true);
    this.physics.add.collider(this.playerBody, this.wallGroup);

    this.playerAuraGfx = this.add.graphics().setDepth(7);
    this.playerSlashGfx = this.add.graphics().setDepth(14);

    if (this.textures.exists('hero-swordsman-idle')) {
      const sprite = this.add.sprite(TOWN_SPAWN_X, TOWN_SPAWN_Y, 'hero-swordsman-idle').setDepth(9);
      if (this.anims.exists('hero-swordsman-idle:loop')) {
        sprite.play('hero-swordsman-idle:loop');
      }
      this.playerVisual = sprite;
      this.playerUsesSprite = true;
    } else {
      const cont = this.add.container(TOWN_SPAWN_X, TOWN_SPAWN_Y).setDepth(9);
      const cloak = this.add.circle(0, 0, 18, 0x0f172a, 1).setStrokeStyle(2, 0x38bdf8, 0.95);
      const blade = this.add.rectangle(16, 0, 22, 5, 0xe0f2fe, 1);
      cont.add([cloak, blade]);
      this.playerVisual = cont;
      this.playerUsesSprite = false;
    }
  }

  private setPlayerAnim(key: string): void {
    if (!this.playerUsesSprite) return;
    const sprite = this.playerVisual as Phaser.GameObjects.Sprite;
    const animKey = `${key}:loop`;
    if (this.anims.exists(animKey) && sprite.anims.currentAnim?.key !== animKey) {
      sprite.play(animKey, true);
    }
  }

  // --- Inimigos da Dungeon ---

  private spawnAllDungeonEnemies(): void {
    // Limpa inimigos anteriores caso seja respawn Lethal Standard
    for (const enemy of this.enemies) {
      enemy.bodyObj.destroy();
      enemy.visual.destroy();
      enemy.telegraphGfx.destroy();
      enemy.barGfx.destroy();
      enemy.statusLabel.destroy();
    }
    this.enemies = [];

    for (const zone of this.floorDef.zones) {
      for (const spawn of zone.enemySpawns) {
        const def = this.enemyCatalog.get(spawn.enemyId);
        if (!def) continue;
        this.spawnEnemy(def, zone.id, spawn.x, spawn.y);
      }
    }
  }

  private spawnEnemy(def: EnemyDefinition, zoneId: string, x: number, y: number): void {
    const isElite = def.tier === 'elite';
    const bodyObj = this.physics.add.image(x, y, '__DEFAULT');
    bodyObj.setVisible(false);
    bodyObj.setCircle(isElite ? 24 : 17);
    bodyObj.setCollideWorldBounds(true);
    this.physics.add.collider(bodyObj, this.wallGroup);

    let visual: Phaser.GameObjects.Sprite | Phaser.GameObjects.Container;
    let usesSprite = false;
    if (this.textures.exists(def.spriteAssetId)) {
      const sprite = this.add.sprite(x, y, def.spriteAssetId).setDepth(8);
      if (isElite) {
        sprite.setScale(1.18);
      }
      if (this.anims.exists(`${def.spriteAssetId}:loop`)) {
        sprite.play(`${def.spriteAssetId}:loop`);
      }
      visual = sprite;
      usesSprite = true;
    } else {
      const cont = this.add.container(x, y).setDepth(8);
      const radius = isElite ? 26 : 18;
      const color = isElite ? 0x991b1b : def.id === 'kobold-sentinel' ? 0x475569 : def.id === 'ruin-stalker' ? 0x312e81 : 0x7c2d12;
      const circle = this.add.circle(0, 0, radius, color, 1).setStrokeStyle(2, isElite ? 0xfacc15 : 0xf87171, 0.9);
      cont.add(circle);
      visual = cont;
    }

    const telegraphGfx = this.add.graphics().setDepth(4);
    const barGfx = this.add.graphics().setDepth(12);
    const statusLabel = this.add
      .text(x, y - (isElite ? 58 : 44), isElite ? `★ ELITE • ${def.name}` : def.name, {
        fontSize: isElite ? '11px' : '10px',
        fontStyle: 'bold',
        color: isElite ? '#fde047' : '#e2e8f0',
        backgroundColor: 'rgba(7, 11, 20, 0.72)',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setDepth(13);

    this.enemies.push({
      uid: this.enemyUidCounter++,
      def,
      zoneId,
      spawnX: x,
      spawnY: y,
      bodyObj,
      visual,
      usesSprite,
      hp: def.maxHp,
      maxHp: def.maxHp,
      poise: def.poise,
      maxPoise: def.poise,
      aiState: 'idle',
      stateTimerMs: 0,
      attackCooldownMs: 600 + Math.floor(Math.random() * 600),
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      aimAngle: 0,
      isCrimsonAttack: false,
      telegraphDurationMs: def.telegraphMs,
      attackHasHit: false,
      exposedTimerMs: 0,
      staggerTimerMs: 0,
      timeSinceHitMs: 0,
      bleedStacks: 0,
      bleedDurationMs: 0,
      bleedTickAccMs: 0,
      telegraphGfx,
      barGfx,
      statusLabel,
    });
  }

  // --- Atmosfera & Minimapa ---

  private createAtmosphereAndMinimap(): void {
    this.atmosphereGfx = this.add.graphics().setScrollFactor(0).setDepth(25);
    this.minimapGfx = this.add.graphics().setScrollFactor(0).setDepth(30);
    this.minimapLabel = this.add
      .text(this.scale.width - 110, 146, 'MINIMAPA • ANDAR 1', {
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#7dd3fc',
        backgroundColor: 'rgba(7, 11, 20, 0.8)',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(31);
  }

  private drawAtmosphereOverlay(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    this.atmosphereGfx.clear();

    if (this.inSafeTown) {
      // Tom quente acolhedor nas bordas da Vila de Valbanna
      this.atmosphereGfx.fillStyle(0xfde68a, 0.05);
      this.atmosphereGfx.fillRect(0, 0, w, h);
      this.atmosphereGfx.lineStyle(18, 0xf59e0b, 0.08);
      this.atmosphereGfx.strokeRect(0, 0, w, h);
    } else {
      // Vinheta azul-frio tensa nas Catacumbas
      this.atmosphereGfx.fillStyle(0x0f172a, 0.14);
      this.atmosphereGfx.fillRect(0, 0, w, h);
      this.atmosphereGfx.lineStyle(32, 0x020617, 0.42);
      this.atmosphereGfx.strokeRect(0, 0, w, h);
    }
  }

  private drawMinimap(): void {
    const mapW = 176;
    const mapH = 132;
    const ox = this.scale.width - mapW - 22;
    const oy = 158;
    const scaleX = mapW / WORLD_WIDTH;
    const scaleY = mapH / WORLD_HEIGHT;

    this.minimapLabel.setPosition(ox + mapW / 2, oy - 11);

    const g = this.minimapGfx;
    g.clear();

    // Moldura holográfica do minimapa
    g.fillStyle(0x070d1b, 0.84);
    g.fillRect(ox - 4, oy - 4, mapW + 8, mapH + 8);
    g.lineStyle(1.5, 0x38bdf8, 0.72);
    g.strokeRect(ox - 4, oy - 4, mapW + 8, mapH + 8);

    const hasTrapSense = this.hasTrapSense();

    // Zonas
    for (const zone of this.floorDef.zones) {
      if (zone.isSecret) {
        const wall = this.crackedWalls.find((cw) => cw.secretZoneId === zone.id);
        if (wall && !wall.destroyed && !hasTrapSense) {
          continue;
        }
      }

      const zx = ox + zone.bounds.x * scaleX;
      const zy = oy + zone.bounds.y * scaleY;
      const zw = zone.bounds.width * scaleX;
      const zh = zone.bounds.height * scaleY;

      const fillColor =
        zone.type === 'safe_town'
          ? 0x166534
          : zone.isSecret
            ? 0x854d0e
            : zone.type === 'boss_chamber'
              ? 0x1e3a8a
              : 0x1e293b;

      g.fillStyle(fillColor, zone.id === this.currentZoneId ? 0.9 : 0.58);
      g.fillRect(zx, zy, zw, zh);
      g.lineStyle(1, zone.id === this.currentZoneId ? 0x38bdf8 : 0x475569, 0.8);
      g.strokeRect(zx, zy, zw, zh);
    }

    // Atalhos (âmbar se trancado, verde se aberto)
    for (const sc of this.shortcuts) {
      const sx = ox + sc.spec.gatePosition.x * scaleX;
      const sy = oy + sc.spec.gatePosition.y * scaleY;
      g.fillStyle(sc.unlocked ? 0x4ade80 : 0xf59e0b, 1);
      g.fillRect(sx - 3, sy - 4, 6, 8);
    }

    // Portão do Chefe (diamante ciano pulsante)
    const bx = ox + BOSS_PORTAL_X * scaleX;
    const by = oy + BOSS_PORTAL_Y * scaleY;
    g.fillStyle(0x22d3ee, 1);
    g.fillCircle(bx, by, 4.5);
    g.lineStyle(1.5, 0xf8fafc, 0.9);
    g.strokeCircle(bx, by, 6);

    // Inimigos vivos próximos (ou elite visível em maior distância)
    for (const enemy of this.enemies) {
      if (enemy.aiState === 'dead') continue;
      const dist = Phaser.Math.Distance.Between(
        this.playerBody.x,
        this.playerBody.y,
        enemy.bodyObj.x,
        enemy.bodyObj.y
      );
      if (dist > 780 && enemy.def.tier !== 'elite') continue;

      const ex = ox + enemy.bodyObj.x * scaleX;
      const ey = oy + enemy.bodyObj.y * scaleY;
      g.fillStyle(enemy.def.tier === 'elite' ? 0xfacc15 : 0xef4444, 0.95);
      g.fillCircle(ex, ey, enemy.def.tier === 'elite' ? 3.5 : 2.3);
    }

    // Jogador (ponto branco-ciano brilhante)
    const px = ox + this.playerBody.x * scaleX;
    const py = oy + this.playerBody.y * scaleY;
    g.fillStyle(0xf8fafc, 1);
    g.fillCircle(px, py, 3.5);
    g.lineStyle(1.5, 0x38bdf8, 1);
    g.strokeCircle(px, py, 5);
  }

  // --- DOM Overlays de Exploração & Morte ---

  private mountDungeonDomOverlays(): void {
    if (!document.getElementById(DUNGEON_UI_STYLE_ID)) {
      const style = document.createElement('style');
      style.id = DUNGEON_UI_STYLE_ID;
      style.textContent = DUNGEON_UI_CSS;
      document.head.appendChild(style);
    }

    const root = document.getElementById('hud-root');
    if (!root) return;

    const banner = document.createElement('div');
    banner.className = 'sao-zone-banner safe';
    banner.innerHTML = `
      <div class="sao-zone-kicker" data-role="zone-kicker">ZONA SEGURA — VILA DE VALBANNA</div>
      <div class="sao-zone-name" data-role="zone-name">PRAÇA DA FONTE</div>
    `;
    root.appendChild(banner);
    this.zoneBannerEl = banner;
    this.zoneKickerEl = banner.querySelector('[data-role="zone-kicker"]');
    this.zoneNameEl = banner.querySelector('[data-role="zone-name"]');

    const meta = document.createElement('div');
    meta.className = 'sao-dungeon-meta';
    root.appendChild(meta);
    this.metaBarEl = meta;
    this.updateMetaBar();

    const pill = document.createElement('div');
    pill.className = 'sao-interact-pill';
    pill.innerHTML = `<span class="sao-interact-key">F / ENTER</span><span data-role="interact-text"></span>`;
    root.appendChild(pill);
    this.interactPillEl = pill;
    this.interactTextEl = pill.querySelector('[data-role="interact-text"]');

    const death = document.createElement('div');
    death.className = 'sao-death-overlay';
    death.innerHTML = `
      <div class="sao-death-card">
        <div class="sao-death-kicker">AVATAR ESTILHAÇADO • CATACUMBAS DE VALBANNA</div>
        <div class="sao-death-title">VOCÊ CAIU</div>
        <div class="sao-death-desc" data-role="death-desc">
          Pelo protocolo Lethal Standard, você retornará à Praça da Fonte em Valbanna.
          Os inimigos das catacumbas serão restaurados, mas atalhos destravados e segredos permanecem.
        </div>
        <button type="button" class="sao-death-btn" data-action="revive-valbanna">
          RETORNAR A VALBANNA (LETHAL STANDARD)
        </button>
      </div>
    `;
    root.appendChild(death);
    this.deathOverlayEl = death;
    this.deathDescEl = death.querySelector('[data-role="death-desc"]');

    const reviveBtn = death.querySelector<HTMLButtonElement>('[data-action="revive-valbanna"]');
    reviveBtn?.addEventListener('click', () => {
      if (gameSession.isActiveSlotDead()) {
        this.deathOverlayEl?.classList.remove('visible');
        this.scene.start('TitleScene');
      } else {
        this.reviveAtValbanna();
      }
    });
  }

  private updateMetaBar(): void {
    if (!this.metaBarEl) return;
    const totalLore = this.floorDef.loreTriggers.length;
    const unlockedShortcuts = this.shortcuts.filter((s) => s.unlocked).length;
    this.metaBarEl.innerHTML = `
      <span>COL: <b>${this.playerCol}</b></span>
      <span>DIÁRIOS: <b>${this.discoveredLoreIds.size}/${totalLore}</b></span>
      <span>ATALHOS: <b>${unlockedShortcuts}/${this.shortcuts.length}</b></span>
    `;
  }

  // --- Inputs & Eventos ---

  private setupInputs(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    this.keys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      J: kb.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      K: kb.addKey(Phaser.Input.Keyboard.KeyCodes.K),
      L: kb.addKey(Phaser.Input.Keyboard.KeyCodes.L),
      Q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      R: kb.addKey(Phaser.Input.Keyboard.KeyCodes.R),
      F: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      T: kb.addKey(Phaser.Input.Keyboard.KeyCodes.T),
      I: kb.addKey(Phaser.Input.Keyboard.KeyCodes.I),
      H: kb.addKey(Phaser.Input.Keyboard.KeyCodes.H),
      C: kb.addKey(Phaser.Input.Keyboard.KeyCodes.C),
      V: kb.addKey(Phaser.Input.Keyboard.KeyCodes.V),
      SPACE: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      SHIFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      ENTER: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER),
      UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };

    this.input.mouse?.disableContextMenu();

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.isUiBlockingInput()) return;
      if (pointer.rightButtonDown()) {
        this.rightMouseDown = true;
        this.beginGuardOrParry();
      } else if (pointer.leftButtonDown()) {
        this.facePointer(pointer);
        this.tryLightAttack();
      }
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.rightButtonDown()) {
        this.rightMouseDown = false;
      }
    });
  }

  private bindEvents(): void {
    this.unsubscribers.push(
      eventBus.on('build:changed', () => {
        this.recomputePlayerBuild(false);
        this.syncHudImmediate();
      }),
      eventBus.on('session:changed', ({ save }) => {
        this.playerCol = save.col;
        this.recomputePlayerBuild(false);
        this.updateMetaBar();
        this.syncHudImmediate();
      }),
      eventBus.on('combat:use-consumable', ({ itemId }) => {
        this.tryUseConsumable(itemId);
      }),
      eventBus.on('combat:action-request', ({ action }) => {
        if (action === 'restart') {
          this.reviveAtValbanna();
        } else if (action === 'title') {
          this.scene.start('TitleScene');
        }
      })
    );
  }

  private isUiBlockingInput(): boolean {
    return (
      skillTreeOverlay.isOpen() ||
      rpgMenuOverlay.isOpen() ||
      (this.dialogOverlay?.isOpen() ?? false) ||
      this.playerState === 'dead'
    );
  }

  private hasTrapSense(): boolean {
    return (
      playerBuildStore.isUnlocked('surv-trap-sense') ||
      playerBuildStore.isUnlocked('survival-trap-sense')
    );
  }

  // --- Game Loop Principal ---

  update(_time: number, rawDelta: number): void {
    const dtMs = Math.min(rawDelta, 50);

    // Toggle Árvore de Habilidades [T]
    if (Phaser.Input.Keyboard.JustDown(this.keys.T) && !(this.dialogOverlay?.isOpen() ?? false)) {
      if (rpgMenuOverlay.isOpen()) rpgMenuOverlay.close();
      eventBus.emit('ui:toggle-skill-tree', {});
    }

    // Toggle Menu RPG [I]
    if (Phaser.Input.Keyboard.JustDown(this.keys.I) && !(this.dialogOverlay?.isOpen() ?? false)) {
      if (skillTreeOverlay.isOpen()) skillTreeOverlay.close();
      eventBus.emit('ui:toggle-rpg-menu', {});
    }

    if (this.isUiBlockingInput()) {
      this.playerBody.setVelocity(0, 0);
      for (const enemy of this.enemies) {
        if (enemy.aiState !== 'dead') {
          enemy.bodyObj.setVelocity(0, 0);
        }
      }
      return;
    }

    // Atalhos de Cristais Consumíveis [H] Cura, [C] Antídoto, [V] Teleporte
    if (Phaser.Input.Keyboard.JustDown(this.keys.H)) {
      this.tryUseConsumable('item-healing-crystal');
    } else if (Phaser.Input.Keyboard.JustDown(this.keys.C)) {
      this.tryUseConsumable('item-antidote-crystal');
    } else if (Phaser.Input.Keyboard.JustDown(this.keys.V)) {
      this.tryUseConsumable('item-teleport-crystal');
    }

    if (this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - dtMs);
      this.playerBody.setVelocity(0, 0);
      for (const enemy of this.enemies) {
        if (enemy.aiState !== 'dead') enemy.bodyObj.setVelocity(0, 0);
      }
      return;
    }

    this.updateTimers(dtMs);
    this.handlePlayerInputs();
    this.updatePlayerState(dtMs);
    this.updateZonePresence(false);
    this.updateSafeTownRegen(dtMs);
    this.updateTraps(dtMs);
    this.updateCrackedWallHints();
    this.updateEnemies(dtMs);
    this.updateInteractables();
    this.syncPlayerVisual();
    this.drawMinimap();

    this.hudSyncTimerMs += dtMs;
    if (this.hudSyncTimerMs >= 50) {
      this.hudSyncTimerMs = 0;
      this.syncHudImmediate();
    }
  }

  private updateTimers(dtMs: number): void {
    if (this.dodgeCooldownMs > 0) this.dodgeCooldownMs = Math.max(0, this.dodgeCooldownMs - dtMs);
    if (this.parryWindowRemainingMs > 0) {
      this.parryWindowRemainingMs = Math.max(0, this.parryWindowRemainingMs - dtMs);
    }
    if (this.comboResetTimerMs > 0) {
      this.comboResetTimerMs -= dtMs;
      if (this.comboResetTimerMs <= 0) this.lightComboStep = 0;
    }
    if (this.comboDecayMs > 0) {
      this.comboDecayMs -= dtMs;
      if (this.comboDecayMs <= 0) this.comboCounter = 0;
    }
    if (this.evasiveFocusBuffMs > 0) {
      this.evasiveFocusBuffMs = Math.max(0, this.evasiveFocusBuffMs - dtMs);
    }

    for (const [id, cd] of this.skillCooldowns.entries()) {
      if (cd > 0) {
        this.skillCooldowns.set(id, Math.max(0, cd - dtMs));
      }
    }

    // Regeneração de Stamina e SP
    if (this.staminaRegenDelayMs > 0) {
      this.staminaRegenDelayMs = Math.max(0, this.staminaRegenDelayMs - dtMs);
    } else if (this.playerState === 'idle') {
      const rate = computeStaminaRegenPerSec(DEFAULT_PLAYER_ATTRIBUTES.agi, this.isBlocking);
      this.playerStamina = Math.min(this.playerStats.maxStamina, this.playerStamina + (rate * dtMs) / 1000);
    }

    const spRate = computeSpRegenPerSec(DEFAULT_PLAYER_ATTRIBUTES.foc);
    this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + (spRate * dtMs) / 1000);
  }

  private handlePlayerInputs(): void {
    // Interação contextual [Enter] ou [F] quando há objeto interativo próximo
    if (
      this.activeInteractable &&
      (Phaser.Input.Keyboard.JustDown(this.keys.ENTER) ||
        Phaser.Input.Keyboard.JustDown(this.keys.F))
    ) {
      this.activeInteractable.onInteract();
      return;
    }

    // Bloqueio / Parry
    if (Phaser.Input.Keyboard.JustDown(this.keys.L)) {
      this.beginGuardOrParry();
    }
    this.isBlocking =
      this.playerState === 'idle' && (this.keys.L.isDown || this.rightMouseDown);

    // Esquiva
    if (
      Phaser.Input.Keyboard.JustDown(this.keys.SPACE) ||
      Phaser.Input.Keyboard.JustDown(this.keys.SHIFT)
    ) {
      this.tryDodge();
    }

    // Ataques básicos
    if (Phaser.Input.Keyboard.JustDown(this.keys.J)) {
      this.tryLightAttack();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.K)) {
      this.tryHeavyAttack();
    }

    // Sword Skills (Q / E / R / F)
    if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) this.trySwordSkill(0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) this.trySwordSkill(1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) this.trySwordSkill(2);
    if (!this.activeInteractable && Phaser.Input.Keyboard.JustDown(this.keys.F)) {
      this.trySwordSkill(3);
    }
  }

  private beginGuardOrParry(): void {
    if (this.playerState !== 'idle' && this.playerState !== 'attack_recovery') return;
    if (this.playerState === 'attack_recovery') {
      this.playerState = 'idle';
      this.activeAttack = null;
    }
    this.isBlocking = true;
    this.parryWindowRemainingMs = PARRY_WINDOW_MS + this.skillBonuses.parryWindowBonusMs;
    this.setPlayerAnim('hero-swordsman-parry');
  }

  private facePointer(pointer: Phaser.Input.Pointer): void {
    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    this.facingAngle = Phaser.Math.Angle.Between(
      this.playerBody.x,
      this.playerBody.y,
      worldPoint.x,
      worldPoint.y
    );
  }

  private getMovementVector(): Phaser.Math.Vector2 {
    let vx = 0;
    let vy = 0;
    if (this.keys.A.isDown || this.keys.LEFT.isDown) vx -= 1;
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) vx += 1;
    if (this.keys.W.isDown || this.keys.UP.isDown) vy -= 1;
    if (this.keys.S.isDown || this.keys.DOWN.isDown) vy += 1;
    const vec = new Phaser.Math.Vector2(vx, vy);
    if (vec.lengthSq() > 0) vec.normalize();
    return vec;
  }

  private tryDodge(): void {
    if (this.dodgeCooldownMs > 0) return;
    if (
      this.playerState !== 'idle' &&
      this.playerState !== 'attack_recovery'
    ) {
      return;
    }
    if (this.playerStamina < STAMINA_COST_DODGE) return;

    this.playerStamina -= STAMINA_COST_DODGE;
    this.staminaRegenDelayMs = STAMINA_REGEN_DELAY_MS;
    this.isBlocking = false;
    this.activeAttack = null;
    this.playerState = 'dodge';
    this.playerStateTimerMs = DODGE_DURATION_MS;
    this.dodgeElapsedMs = 0;
    this.dodgeCooldownMs = DODGE_DURATION_MS + DODGE_COOLDOWN_MS;
    this.dodgeEvadedHit = false;

    const move = this.getMovementVector();
    if (move.lengthSq() > 0) {
      this.dodgeDir.copy(move);
      this.facingAngle = Math.atan2(move.y, move.x);
    } else {
      this.dodgeDir.set(Math.cos(this.facingAngle), Math.sin(this.facingAngle));
    }

    this.setPlayerAnim('hero-swordsman-dodge');
  }

  private tryLightAttack(): void {
    if (this.playerState !== 'idle' && this.playerState !== 'attack_recovery') return;
    const cost = Math.max(4, Math.floor(STAMINA_COST_LIGHT * (1 - this.skillBonuses.lightStaminaDiscount)));
    if (this.playerStamina < cost) return;

    this.playerStamina -= cost;
    this.staminaRegenDelayMs = STAMINA_REGEN_DELAY_MS;
    this.isBlocking = false;

    const step = this.lightComboStep % 3;
    this.lightComboStep = (step + 1) % 3;
    this.comboResetTimerMs = 900;

    const motionValues = [1.0, 1.05, 1.25] as const;
    const mv = motionValues[step] ?? 1.0;
    const recoveryBase = step === 2 ? 230 : 155;
    const recoveryMs = Math.max(90, Math.floor(recoveryBase * (1 - this.skillBonuses.lightRecoveryReduce)));

    this.startPlayerAttack({
      id: `light-${step + 1}`,
      motionValue: mv,
      basePoiseDamage: step === 2 ? 32 : 22,
      range: 86,
      arcHalfRad: Phaser.Math.DegToRad(68),
      isSwordSkill: false,
      isHeavy: false,
      startupMs: 95,
      activeMs: 85,
      recoveryMs,
      dashSpeed: 120,
      auraColor: 0x38bdf8,
      spGainOnHit: SP_GAIN_LIGHT_HIT,
      hitEnemyIds: new Set(),
      hitWallIds: new Set(),
    });
  }

  private tryHeavyAttack(): void {
    if (this.playerState !== 'idle' && this.playerState !== 'attack_recovery') return;
    if (this.playerStamina < STAMINA_COST_HEAVY) return;

    this.playerStamina -= STAMINA_COST_HEAVY;
    this.staminaRegenDelayMs = STAMINA_REGEN_DELAY_MS;
    this.isBlocking = false;
    this.lightComboStep = 0;

    this.startPlayerAttack({
      id: 'heavy',
      motionValue: 1.65,
      basePoiseDamage: 58,
      range: 98,
      arcHalfRad: Phaser.Math.DegToRad(82),
      isSwordSkill: false,
      isHeavy: true,
      startupMs: 220,
      activeMs: 105,
      recoveryMs: 280,
      dashSpeed: 170,
      auraColor: 0xfacc15,
      spGainOnHit: SP_GAIN_HEAVY_HIT,
      hitEnemyIds: new Set(),
      hitWallIds: new Set(),
    });
  }

  private trySwordSkill(slotIndex: number): void {
    const skill = this.activeSkills[slotIndex];
    if (!skill) return;

    const canSkillConnect =
      this.skillBonuses.skillConnectEnabled &&
      this.playerState === 'post_motion_lock' &&
      this.playerStateTimerMs <= 180 &&
      this.lastSkillIdUsed !== skill.id;

    if (this.playerState !== 'idle' && this.playerState !== 'attack_recovery' && !canSkillConnect) {
      return;
    }

    const cd = this.skillCooldowns.get(skill.id) ?? 0;
    if (cd > 0 || this.playerSp < skill.spCost) return;

    this.playerSp -= skill.spCost;
    this.skillCooldowns.set(skill.id, skill.cooldownMs);
    this.isBlocking = false;
    this.lastSkillIdUsed = skill.id;

    this.startPlayerAttack({
      id: skill.id,
      motionValue: skill.motionValue,
      basePoiseDamage: skill.poiseDamage,
      range: skill.range,
      arcHalfRad: skill.arcHalfRad,
      isSwordSkill: true,
      isHeavy: true,
      startupMs: skill.startupMs,
      activeMs: skill.activeMs,
      recoveryMs: skill.postMotionLockMs,
      dashSpeed: skill.dashSpeed,
      auraColor: skill.auraNum,
      spGainOnHit: 0,
      hitEnemyIds: new Set(),
      hitWallIds: new Set(),
      isAoeBurst: skill.isAoeBurst,
      extraArmorPen: skill.extraArmorPen,
      extraCritRate: skill.extraCritRate,
      extraDamageBonus: canSkillConnect ? 0.15 : 0,
    });
  }

  private startPlayerAttack(attack: ActivePlayerAttack): void {
    this.activeAttack = attack;
    this.playerState = attack.isSwordSkill ? 'skill_startup' : 'attack_startup';
    this.playerStateTimerMs = attack.startupMs;

    if (attack.isSwordSkill) {
      this.setPlayerAnim('hero-swordsman-skill');
    } else {
      this.setPlayerAnim('hero-swordsman-attack');
    }
  }

  private updatePlayerState(dtMs: number): void {
    this.playerAuraGfx.clear();

    if (this.playerState === 'idle') {
      const move = this.getMovementVector();
      const speedMult = this.isBlocking ? 0.45 : 1.0;
      const lowHpMove =
        this.playerHp / this.playerStats.maxHp < 0.35 ? this.skillBonuses.lowHpMoveSpeedBonus : 0;
      const speed = this.playerStats.moveSpeed * (1 + lowHpMove) * speedMult;

      this.playerBody.setVelocity(move.x * speed, move.y * speed);
      if (move.lengthSq() > 0) {
        this.facingAngle = Math.atan2(move.y, move.x);
        if (!this.isBlocking) {
          this.setPlayerAnim('hero-swordsman-run');
        }
      } else if (!this.isBlocking) {
        this.setPlayerAnim('hero-swordsman-idle');
      }

      if (this.isBlocking) {
        this.playerAuraGfx.lineStyle(3, this.parryWindowRemainingMs > 0 ? 0xfef08a : 0x38bdf8, 0.85);
        this.playerAuraGfx.strokeCircle(this.playerBody.x, this.playerBody.y, 26);
      }
      return;
    }

    if (this.playerState === 'dodge') {
      this.dodgeElapsedMs += dtMs;
      this.playerStateTimerMs -= dtMs;
      const dodgeSpeed = (DODGE_DISTANCE_PX / DODGE_DURATION_MS) * 1000;
      this.playerBody.setVelocity(this.dodgeDir.x * dodgeSpeed, this.dodgeDir.y * dodgeSpeed);

      if (this.isPlayerInvulnerable()) {
        this.playerAuraGfx.fillStyle(0x38bdf8, 0.28);
        this.playerAuraGfx.fillCircle(this.playerBody.x, this.playerBody.y, 24);
      }
      if (this.playerStateTimerMs <= 0) {
        this.playerState = 'idle';
      }
      return;
    }

    if (this.playerState === 'guard_break') {
      this.playerBody.setVelocity(0, 0);
      this.playerStateTimerMs -= dtMs;
      if (this.playerStateTimerMs <= 0) {
        this.playerState = 'idle';
      }
      return;
    }

    // Fases de ataque e Sword Skill
    const atk = this.activeAttack;
    if (!atk) {
      this.playerState = 'idle';
      return;
    }

    this.playerStateTimerMs -= dtMs;

    if (this.playerState === 'attack_startup' || this.playerState === 'skill_startup') {
      this.playerBody.setVelocity(0, 0);
      if (atk.isSwordSkill) {
        this.playerAuraGfx.lineStyle(3, atk.auraColor, 0.9);
        this.playerAuraGfx.strokeCircle(this.playerBody.x, this.playerBody.y, 30);
      }
      if (this.playerStateTimerMs <= 0) {
        this.playerState = atk.isSwordSkill ? 'skill_active' : 'attack_active';
        this.playerStateTimerMs = atk.activeMs;
        this.drawPlayerSlashVfx(atk);
      }
      return;
    }

    if (this.playerState === 'attack_active' || this.playerState === 'skill_active') {
      const vx = Math.cos(this.facingAngle) * atk.dashSpeed;
      const vy = Math.sin(this.facingAngle) * atk.dashSpeed;
      this.playerBody.setVelocity(vx, vy);
      this.evaluatePlayerAttackHits(atk);

      if (this.playerStateTimerMs <= 0) {
        this.playerState = atk.isSwordSkill ? 'post_motion_lock' : 'attack_recovery';
        this.playerStateTimerMs = atk.recoveryMs;
      }
      return;
    }

    if (this.playerState === 'attack_recovery' || this.playerState === 'post_motion_lock') {
      this.playerBody.setVelocity(0, 0);
      if (this.playerStateTimerMs <= 0) {
        this.playerState = 'idle';
        this.activeAttack = null;
      }
    }
  }

  private isPlayerInvulnerable(): boolean {
    if (this.playerState !== 'dodge') return false;
    return (
      this.dodgeElapsedMs >= DODGE_IFRAME_START_MS &&
      this.dodgeElapsedMs <= DODGE_IFRAME_START_MS + DODGE_IFRAMES_MS
    );
  }

  private drawPlayerSlashVfx(atk: ActivePlayerAttack): void {
    this.playerSlashGfx.clear();
    const x = this.playerBody.x;
    const y = this.playerBody.y;

    this.playerSlashGfx.lineStyle(atk.isSwordSkill ? 8 : 5, atk.auraColor, 0.85);
    if (atk.isAoeBurst) {
      this.playerSlashGfx.strokeCircle(x, y, atk.range * 0.85);
    } else {
      this.playerSlashGfx.beginPath();
      this.playerSlashGfx.arc(
        x,
        y,
        atk.range * 0.82,
        this.facingAngle - atk.arcHalfRad,
        this.facingAngle + atk.arcHalfRad,
        false
      );
      this.playerSlashGfx.strokePath();
    }

    if (this.textures.exists('vfx-sword-slash-cyan')) {
      const fxX = x + Math.cos(this.facingAngle) * 38;
      const fxY = y + Math.sin(this.facingAngle) * 38;
      const fx = this.add
        .sprite(fxX, fxY, 'vfx-sword-slash-cyan')
        .setDepth(15)
        .setRotation(this.facingAngle)
        .setTint(atk.auraColor)
        .setScale(atk.isSwordSkill ? 1.35 : 0.95);
      if (this.anims.exists('vfx-sword-slash-cyan:loop')) {
        fx.play('vfx-sword-slash-cyan:loop');
      }
      this.time.delayedCall(220, () => fx.destroy());
    }

    this.time.delayedCall(120, () => {
      if (this.scene.isActive()) {
        this.playerSlashGfx.clear();
      }
    });
  }

  private evaluatePlayerAttackHits(atk: ActivePlayerAttack): void {
    const px = this.playerBody.x;
    const py = this.playerBody.y;

    // 1. Verificar paredes rachadas destrutíveis (Salas Secretas!)
    for (const cw of this.crackedWalls) {
      if (cw.destroyed || atk.hitWallIds.has(cw.id)) continue;
      const dist = Phaser.Math.Distance.Between(px, py, cw.x, cw.y);
      if (dist <= atk.range + 48) {
        atk.hitWallIds.add(cw.id);
        this.damageCrackedWall(cw, atk.isHeavy || atk.isSwordSkill ? 2 : 1);
      }
    }

    // 2. Verificar inimigos
    const lowHpRatio = this.playerHp / this.playerStats.maxHp;
    const isLowHp = lowHpRatio < 0.35;
    const nearbyEnemies = this.enemies.filter(
      (e) =>
        e.aiState !== 'dead' &&
        Phaser.Math.Distance.Between(px, py, e.bodyObj.x, e.bodyObj.y) <= 140
    ).length;

    for (const enemy of this.enemies) {
      if (enemy.aiState === 'dead' || atk.hitEnemyIds.has(enemy.uid)) continue;

      const dist = Phaser.Math.Distance.Between(px, py, enemy.bodyObj.x, enemy.bodyObj.y);
      const hitRadius = enemy.def.tier === 'elite' ? 28 : 20;
      if (dist > atk.range + hitRadius) continue;

      if (!atk.isAoeBurst) {
        const angleToEnemy = Phaser.Math.Angle.Between(px, py, enemy.bodyObj.x, enemy.bodyObj.y);
        const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToEnemy - this.facingAngle));
        if (diff > atk.arcHalfRad) continue;
      }

      atk.hitEnemyIds.add(enemy.uid);

      // Sentinela Kobold mitiga ataques leves frontais enquanto não está atordoado/exposto
      const isSentinelShielded =
        enemy.def.id === 'kobold-sentinel' &&
        !atk.isHeavy &&
        !atk.isSwordSkill &&
        enemy.aiState !== 'staggered' &&
        enemy.aiState !== 'exposed';

      const skillPowerBonus =
        (atk.isSwordSkill ? this.skillBonuses.skillDamagePercent : 0) +
        (atk.extraDamageBonus ?? 0) +
        (isLowHp ? this.skillBonuses.lowHpDamageBonus : 0) +
        (nearbyEnemies >= 2 ? this.skillBonuses.multiEnemyDamageBonus : 0) +
        (this.evasiveFocusBuffMs > 0 ? this.skillBonuses.evasiveFocusAtkBonus : 0) +
        (enemy.hp / enemy.maxHp < 0.25 ? this.skillBonuses.lastAttackerDamageBonus : 0);

      if (this.evasiveFocusBuffMs > 0) {
        this.evasiveFocusBuffMs = 0;
      }

      const dmg = calculateDamage({
        attackerAtk: this.playerStats.atk,
        attackerStr: DEFAULT_PLAYER_ATTRIBUTES.str,
        attackerCritRate:
          this.playerStats.critRate +
          (atk.extraCritRate ?? 0) +
          (isLowHp ? this.skillBonuses.lowHpCritRateBonus : 0),
        attackerCritMult: this.playerStats.critMult,
        motionValue: isSentinelShielded ? atk.motionValue * 0.45 : atk.motionValue,
        skillPowerBonus,
        basePoiseDamage: atk.basePoiseDamage,
        poiseDamageMultiplier: 1 + this.skillBonuses.poiseDamagePercent,
        targetDef: enemy.def.def,
        armorPenPercent: this.skillBonuses.armorPenPercent + (atk.extraArmorPen ?? 0),
        targetCurrentPoise: enemy.poise,
        isExposed: enemy.aiState === 'exposed',
        exposeMultiplier: EXPOSED_MULTIPLIER + this.skillBonuses.exposeMultBonus,
        isStaggered: enemy.aiState === 'staggered',
      });

      enemy.hp = Math.max(0, enemy.hp - dmg.finalDamage);
      enemy.poise = Math.max(0, enemy.poise - dmg.poiseDamage);
      enemy.timeSinceHitMs = 0;

      // Acorda inimigo se estava ocioso
      if (enemy.aiState === 'idle') {
        enemy.aiState = 'chase';
      }

      // Ganho de SP e Combo
      if (atk.spGainOnHit > 0) {
        this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + atk.spGainOnHit);
      }
      this.comboCounter += 1;
      this.comboDecayMs = 2600;

      // Sangramento via passiva
      if (this.skillBonuses.bleedOnCrit && (dmg.isCrit || atk.isSwordSkill)) {
        enemy.bleedStacks = Math.min(5, enemy.bleedStacks + 1);
        enemy.bleedDurationMs = 5000;
        if (enemy.bleedStacks >= 5 && this.skillBonuses.hemorrhageBurstMult > 0) {
          const burst = Math.floor(this.playerStats.atk * this.skillBonuses.hemorrhageBurstMult);
          enemy.hp = Math.max(0, enemy.hp - burst);
          enemy.bleedStacks = 0;
          this.spawnFloatingText(enemy.bodyObj.x, enemy.bodyObj.y - 42, `HEMORRAGIA -${burst}`, '#ef4444');
        }
      }

      // Feedback de dano
      const label = isSentinelShielded
        ? `ESCUDO -${dmg.finalDamage}`
        : dmg.isCrit
          ? `CRIT ${dmg.finalDamage}!`
          : `${dmg.finalDamage}`;
      this.spawnFloatingText(
        enemy.bodyObj.x,
        enemy.bodyObj.y - 26,
        label,
        dmg.isCrit ? '#fde047' : isSentinelShielded ? '#94a3b8' : '#f8fafc'
      );

      // Hitstop
      if (enemy.hp <= 0) {
        this.hitstopMs = HITSTOP_KILL_MS;
        this.killEnemy(enemy);
      } else {
        if (dmg.isCrit) this.hitstopMs = HITSTOP_CRIT_MS;
        else if (atk.isSwordSkill) this.hitstopMs = HITSTOP_SKILL_MS;

        if (dmg.poiseBroken && enemy.aiState !== 'exposed') {
          enemy.aiState = 'staggered';
          enemy.staggerTimerMs = STAGGER_DURATION_MS;
          enemy.poise = enemy.maxPoise;
          enemy.telegraphGfx.clear();
          this.spawnFloatingText(enemy.bodyObj.x, enemy.bodyObj.y - 48, 'POSTURA QUEBRADA!', '#38bdf8');
          if (this.skillBonuses.staggerStaminaRecover > 0) {
            this.playerStamina = Math.min(
              this.playerStats.maxStamina,
              this.playerStamina + this.skillBonuses.staggerStaminaRecover
            );
          }
          if (this.skillBonuses.staggerCooldownReduceMs > 0) {
            for (const [sid, cd] of this.skillCooldowns.entries()) {
              this.skillCooldowns.set(sid, Math.max(0, cd - this.skillBonuses.staggerCooldownReduceMs));
            }
          }
        }
      }
    }
  }

  private damageCrackedWall(cw: CrackedWallRuntime, dmg: number): void {
    cw.hp -= dmg;
    this.cameras.main.shake(90, 0.005);

    if (cw.hp > 0) {
      this.spawnFloatingText(cw.x, cw.y - 16, 'RACHADURA!', '#fde68a');
      return;
    }

    cw.destroyed = true;
    cw.collider.disableBody(true, true);
    cw.visual.setVisible(false);
    cw.hintGfx.clear();

    // Partículas de pedra quebrando
    for (let i = 0; i < 10; i++) {
      const shard = this.add
        .rectangle(
          cw.x + Phaser.Math.Between(-40, 40),
          cw.y + Phaser.Math.Between(-16, 16),
          12,
          10,
          0x64748b,
          0.95
        )
        .setDepth(14);
      this.tweens.add({
        targets: shard,
        x: shard.x + Phaser.Math.Between(-65, 65),
        y: shard.y + Phaser.Math.Between(-55, 55),
        alpha: 0,
        angle: Phaser.Math.Between(-180, 180),
        duration: 480,
        onComplete: () => shard.destroy(),
      });
    }

    eventBus.emit('ui:notification', {
      message: 'SALA SECRETA DESCOBERTA! EXPLORE O BAÚ DE RECOMPENSA',
      tone: 'loot',
    });
  }

  private killEnemy(enemy: DungeonEnemy): void {
    enemy.aiState = 'dead';
    enemy.bodyObj.disableBody(true, true);
    enemy.visual.setVisible(false);
    enemy.telegraphGfx.clear();
    enemy.barGfx.clear();
    enemy.statusLabel.setVisible(false);

    // VFX de estilhaçamento poligonal estilo SAO
    if (this.textures.exists('vfx-polygon-shatter')) {
      const fx = this.add.sprite(enemy.bodyObj.x, enemy.bodyObj.y, 'vfx-polygon-shatter').setDepth(15);
      if (this.anims.exists('vfx-polygon-shatter:loop')) {
        fx.play('vfx-polygon-shatter:loop');
      }
      this.time.delayedCall(420, () => fx.destroy());
    } else {
      for (let i = 0; i < 8; i++) {
        const poly = this.add
          .rectangle(enemy.bodyObj.x, enemy.bodyObj.y, 10, 10, 0x38bdf8, 0.9)
          .setDepth(15);
        this.tweens.add({
          targets: poly,
          x: enemy.bodyObj.x + Phaser.Math.Between(-48, 48),
          y: enemy.bodyObj.y + Phaser.Math.Between(-48, 48),
          alpha: 0,
          duration: 380,
          onComplete: () => poly.destroy(),
        });
      }
    }

    const colGain = enemy.def.colReward;
    const drops: Array<{ itemId: string; qty?: number }> = [];
    if (enemy.def.tier === 'elite') {
      drops.push({ itemId: 'mat-cobalt-shard', qty: 1 });
    } else if (Math.random() < 0.4) {
      drops.push({ itemId: 'mat-iron-ingot', qty: 1 });
    }
    gameSession.recordEnemyKill(enemy.def.id, colGain, drops);
    this.playerCol = gameSession.getActiveSave().col;
    this.updateMetaBar();
    const dropNote = drops.length > 0 ? ` • +1 ${drops[0]?.itemId === 'mat-cobalt-shard' ? 'COBALT' : 'FERRO'}` : '';
    this.spawnFloatingText(enemy.bodyObj.x, enemy.bodyObj.y - 34, `+${colGain} COL${dropNote}`, '#facc15');

    if (enemy.def.tier === 'elite') {
      playerBuildStore.addPoints(1);
      eventBus.emit('ui:notification', {
        message: `ELITE DERROTADO: ${enemy.def.name.toUpperCase()} (+1 PT SKILL • +${colGain} COL • +1 FRAGMENTO DE COBALTO)`,
        tone: 'loot',
      });
    }
  }

  // --- IA dos Inimigos ---

  private updateEnemies(dtMs: number): void {
    const px = this.playerBody.x;
    const py = this.playerBody.y;
    const quietStep = playerBuildStore.isUnlocked('surv-quiet-step');
    const aggroRange = quietStep ? 250 : 380;

    for (const enemy of this.enemies) {
      if (enemy.aiState === 'dead') continue;

      const ex = enemy.bodyObj.x;
      const ey = enemy.bodyObj.y;
      const dist = Phaser.Math.Distance.Between(ex, ey, px, py);

      // Sangramento periódico
      if (enemy.bleedStacks > 0) {
        enemy.bleedDurationMs -= dtMs;
        enemy.bleedTickAccMs += dtMs;
        if (enemy.bleedTickAccMs >= 1000) {
          enemy.bleedTickAccMs = 0;
          const bleedDmg = Math.max(2, Math.floor(this.playerStats.atk * 0.08 * enemy.bleedStacks));
          enemy.hp = Math.max(0, enemy.hp - bleedDmg);
          this.spawnFloatingText(ex, ey - 20, `-${bleedDmg}`, '#f87171');
          if (enemy.hp <= 0) {
            this.killEnemy(enemy);
            continue;
          }
        }
        if (enemy.bleedDurationMs <= 0) {
          enemy.bleedStacks = 0;
        }
      }

      // Regeneração de Poise após 3s sem dano
      enemy.timeSinceHitMs += dtMs;
      if (enemy.timeSinceHitMs >= POISE_REGEN_DELAY_MS && enemy.poise < enemy.maxPoise) {
        enemy.poise = Math.min(
          enemy.maxPoise,
          enemy.poise + (enemy.maxPoise * POISE_REGEN_RATE_RATIO * dtMs) / 1000
        );
      }

      if (enemy.attackCooldownMs > 0) {
        enemy.attackCooldownMs = Math.max(0, enemy.attackCooldownMs - dtMs);
      }

      // Se jogador entrou na Zona Segura, inimigo recua para seu ponto inicial
      if (this.inSafeTown) {
        enemy.telegraphGfx.clear();
        const distHome = Phaser.Math.Distance.Between(ex, ey, enemy.spawnX, enemy.spawnY);
        if (distHome > 24) {
          const homeAngle = Phaser.Math.Angle.Between(ex, ey, enemy.spawnX, enemy.spawnY);
          enemy.bodyObj.setVelocity(
            Math.cos(homeAngle) * enemy.def.moveSpeed * 0.8,
            Math.sin(homeAngle) * enemy.def.moveSpeed * 0.8
          );
        } else {
          enemy.bodyObj.setVelocity(0, 0);
          enemy.aiState = 'idle';
        }
        this.syncEnemyVisualAndBars(enemy);
        continue;
      }

      if (enemy.aiState === 'exposed') {
        enemy.bodyObj.setVelocity(0, 0);
        enemy.exposedTimerMs -= dtMs;
        if (enemy.exposedTimerMs <= 0) {
          enemy.aiState = 'chase';
        }
        this.syncEnemyVisualAndBars(enemy);
        continue;
      }

      if (enemy.aiState === 'staggered') {
        enemy.bodyObj.setVelocity(0, 0);
        enemy.staggerTimerMs -= dtMs;
        if (enemy.staggerTimerMs <= 0) {
          enemy.aiState = 'chase';
        }
        this.syncEnemyVisualAndBars(enemy);
        continue;
      }

      if (enemy.aiState === 'idle') {
        enemy.bodyObj.setVelocity(0, 0);
        if (dist <= aggroRange) {
          enemy.aiState = 'chase';
        }
        this.syncEnemyVisualAndBars(enemy);
        continue;
      }

      if (enemy.aiState === 'chase' || enemy.aiState === 'strafe') {
        // Desiste se muito longe do spawn
        if (dist > 640) {
          enemy.aiState = 'idle';
          enemy.bodyObj.setVelocity(0, 0);
          this.syncEnemyVisualAndBars(enemy);
          continue;
        }

        const attackRange = enemy.def.tier === 'elite' ? 112 : 84;
        const angleToPlayer = Phaser.Math.Angle.Between(ex, ey, px, py);

        if (dist <= attackRange && enemy.attackCooldownMs <= 0) {
          enemy.aiState = 'telegraph';
          enemy.aimAngle = angleToPlayer;
          enemy.attackHasHit = false;
          // Elite usa golpes carmesins indefensáveis com frequência; Sentinel/Stalker ocasionalmente
          enemy.isCrimsonAttack =
            enemy.def.tier === 'elite'
              ? Math.random() < 0.65
              : enemy.def.id === 'kobold-sentinel' || enemy.def.id === 'ruin-stalker'
                ? Math.random() < 0.35
                : false;
          enemy.telegraphDurationMs = enemy.def.telegraphMs;
          enemy.stateTimerMs = enemy.telegraphDurationMs;
          enemy.bodyObj.setVelocity(0, 0);
        } else if (dist > attackRange * 0.85) {
          enemy.bodyObj.setVelocity(
            Math.cos(angleToPlayer) * enemy.def.moveSpeed,
            Math.sin(angleToPlayer) * enemy.def.moveSpeed
          );
        } else {
          const strafeAngle = angleToPlayer + (Math.PI / 2) * enemy.strafeDir;
          enemy.bodyObj.setVelocity(
            Math.cos(strafeAngle) * enemy.def.moveSpeed * 0.65,
            Math.sin(strafeAngle) * enemy.def.moveSpeed * 0.65
          );
        }

        this.syncEnemyVisualAndBars(enemy);
        continue;
      }

      if (enemy.aiState === 'telegraph') {
        enemy.bodyObj.setVelocity(0, 0);
        enemy.stateTimerMs -= dtMs;
        const progress = 1 - Math.max(0, enemy.stateTimerMs) / enemy.telegraphDurationMs;
        this.drawEnemyTelegraph(enemy, progress);

        if (enemy.stateTimerMs <= 0) {
          enemy.telegraphGfx.clear();
          enemy.aiState = 'attack';
          enemy.stateTimerMs = 150;
          const lunge = enemy.def.tier === 'elite' ? 240 : 200;
          enemy.bodyObj.setVelocity(Math.cos(enemy.aimAngle) * lunge, Math.sin(enemy.aimAngle) * lunge);
        }
        this.syncEnemyVisualAndBars(enemy);
        continue;
      }

      if (enemy.aiState === 'attack') {
        enemy.stateTimerMs -= dtMs;
        if (!enemy.attackHasHit) {
          const strikeRange = enemy.def.tier === 'elite' ? 124 : 92;
          if (dist <= strikeRange) {
            const angleToPlayer = Phaser.Math.Angle.Between(ex, ey, px, py);
            const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToPlayer - enemy.aimAngle));
            if (diff <= Phaser.Math.DegToRad(75)) {
              enemy.attackHasHit = true;
              this.applyEnemyHitToPlayer(enemy);
            }
          }
        }
        if (enemy.stateTimerMs <= 0) {
          enemy.bodyObj.setVelocity(0, 0);
          enemy.aiState = 'recover';
          enemy.stateTimerMs = enemy.def.tier === 'elite' ? 680 : 520;
          enemy.attackCooldownMs = enemy.def.tier === 'elite' ? 1150 : 950;
        }
        this.syncEnemyVisualAndBars(enemy);
        continue;
      }

      if (enemy.aiState === 'recover') {
        enemy.bodyObj.setVelocity(0, 0);
        enemy.stateTimerMs -= dtMs;
        if (enemy.stateTimerMs <= 0) {
          enemy.aiState = 'chase';
          enemy.strafeDir = Math.random() < 0.5 ? -1 : 1;
        }
        this.syncEnemyVisualAndBars(enemy);
      }
    }
  }

  private drawEnemyTelegraph(enemy: DungeonEnemy, progress: number): void {
    const g = enemy.telegraphGfx;
    g.clear();
    const color = enemy.isCrimsonAttack ? 0xdc2626 : 0xf59e0b;
    const radius = enemy.def.tier === 'elite' ? 122 : 90;
    const halfArc = Phaser.Math.DegToRad(62);
    const x = enemy.bodyObj.x;
    const y = enemy.bodyObj.y;

    // Contorno externo
    g.lineStyle(2.5, color, 0.9);
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, radius, enemy.aimAngle - halfArc, enemy.aimAngle + halfArc, false);
    g.closePath();
    g.strokePath();

    // Preenchimento crescente até o impacto
    g.fillStyle(color, 0.22 + progress * 0.28);
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, radius * Math.max(0.15, progress), enemy.aimAngle - halfArc, enemy.aimAngle + halfArc, false);
    g.closePath();
    g.fillPath();
  }

  private applyEnemyHitToPlayer(enemy: DungeonEnemy): void {
    if (this.playerState === 'dead') return;

    // I-frames de esquiva
    if (this.isPlayerInvulnerable()) {
      if (!this.dodgeEvadedHit) {
        this.dodgeEvadedHit = true;
        this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 34, 'ESQUIVA PERFEITA!', '#38bdf8');
        if (this.skillBonuses.evasiveFocusSpGain > 0) {
          this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + this.skillBonuses.evasiveFocusSpGain);
          this.evasiveFocusBuffMs = 2000;
        }
      }
      return;
    }

    const isParried = this.isBlocking && this.parryWindowRemainingMs > 0 && !enemy.isCrimsonAttack;
    if (isParried) {
      // PARRY PERFEITO!
      const spGain = SP_GAIN_PERFECT_PARRY + this.skillBonuses.parrySpBonus;
      this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spGain);
      if (this.skillBonuses.parryStaminaRecover > 0) {
        this.playerStamina = Math.min(
          this.playerStats.maxStamina,
          this.playerStamina + this.skillBonuses.parryStaminaRecover
        );
      }

      enemy.aiState = 'exposed';
      enemy.exposedTimerMs = EXPOSED_DURATION_MS + this.skillBonuses.exposeDurationBonusMs;
      enemy.poise = 0;
      enemy.telegraphGfx.clear();
      this.hitstopMs = HITSTOP_PARRY_MS;
      this.cameras.main.shake(120, 0.008);

      if (this.textures.exists('vfx-parry-spark')) {
        const spark = this.add.sprite(this.playerBody.x, this.playerBody.y, 'vfx-parry-spark').setDepth(16);
        if (this.anims.exists('vfx-parry-spark:loop')) {
          spark.play('vfx-parry-spark:loop');
        }
        this.time.delayedCall(260, () => spark.destroy());
      }

      eventBus.emit('combat:parry-flash', {
        spGained: spGain,
        targetName: enemy.def.name,
      });
      return;
    }

    const blockMitigation = Math.max(0.15, BLOCK_DAMAGE_MULTIPLIER - this.skillBonuses.blockMitigationBonus);
    const dmg = calculateDamage({
      attackerAtk: enemy.def.atk,
      motionValue: enemy.isCrimsonAttack ? 1.25 : 1.0,
      targetDef: this.playerStats.def,
      isBlocking: this.isBlocking,
      blockDamageMultiplier: blockMitigation,
      isGuardBroken: this.playerState === 'guard_break',
      isUnblockable: enemy.isCrimsonAttack,
    });

    if (dmg.isBlocked) {
      const stamCost = computeBlockStaminaCost(enemy.def.atk, DEFAULT_PLAYER_ATTRIBUTES.res);
      this.playerStamina = Math.max(0, this.playerStamina - stamCost);
      this.staminaRegenDelayMs = STAMINA_REGEN_DELAY_MS;
      if (this.playerStamina <= 0) {
        this.playerState = 'guard_break';
        this.playerStateTimerMs = GUARD_BREAK_DURATION_MS;
        this.isBlocking = false;
        this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 36, 'GUARD BREAK!', '#ef4444');
      }
    }

    this.inflictDamageToPlayer(dmg.finalDamage, dmg.isBlocked ? '#7dd3fc' : '#f87171');
  }

  private inflictDamageToPlayer(amount: number, color: string): void {
    if (this.playerState === 'dead' || this.inSafeTown) return;

    this.playerHp = Math.max(0, this.playerHp - amount);
    this.comboCounter = 0;
    this.cameras.main.shake(100, 0.006);
    this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 26, `-${amount}`, color);

    // Passiva Vontade de Sobreviver (1x por incursão)
    if (this.playerHp <= 0 && this.skillBonuses.ironWillEnabled && !this.ironWillUsed) {
      this.ironWillUsed = true;
      this.playerHp = 1;
      eventBus.emit('ui:notification', {
        message: 'VONTADE DE SOBREVIVER ATIVADA! (1 HP RESTANTE)',
        tone: 'warning',
      });
      return;
    }

    if (this.playerHp <= 0) {
      this.handlePlayerDeath();
    }
  }

  private tryUseConsumable(itemId: string): void {
    if (this.playerState === 'dead') return;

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
      this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 34, `+${healAmount} HP`, '#4ade80');
      eventBus.emit('ui:notification', { message: `CRISTAL DE CURA USADO (+${healAmount} HP)`, tone: 'info' });
      this.syncHudImmediate();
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
      this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 34, `PURIFICADO +${healAmount} HP`, '#e9d5ff');
      eventBus.emit('ui:notification', { message: 'CRISTAL ANTÍDOTO: STATUS PURIFICADO!', tone: 'info' });
      this.syncHudImmediate();
      return;
    }

    if (itemId === 'item-teleport-crystal') {
      const res = gameSession.consumeItem(itemId);
      if (!res.success) {
        eventBus.emit('ui:notification', { message: 'SEM CRISTAIS DE TELEPORTE NO INVENTÁRIO!', tone: 'warning' });
        return;
      }
      this.playerBody.setPosition(TOWN_SPAWN_X, TOWN_SPAWN_Y);
      this.playerBody.setVelocity(0, 0);
      this.cameras.main.flash(320, 56, 189, 248);
      this.updateZonePresence(true);
      eventBus.emit('ui:notification', {
        message: 'CRISTAL DE TELEPORTE ATIVADO — RETORNO À PRAÇA DA FONTE DE VALBANNA!',
        tone: 'loot',
      });
      this.syncHudImmediate();
    }
  }

  private handlePlayerDeath(): void {
    this.playerState = 'dead';
    this.playerBody.setVelocity(0, 0);
    this.isBlocking = false;
    this.activeAttack = null;

    const deathOutcome = gameSession.handlePlayerDeath();
    this.playerCol = gameSession.getActiveSave().col;
    this.updateMetaBar();

    const reviveBtn = this.deathOverlayEl?.querySelector<HTMLButtonElement>('[data-action="revive-valbanna"]');
    if (deathOutcome.isHardcorePermadeath) {
      if (this.deathDescEl) {
        this.deathDescEl.textContent =
          'MODO AINCRAD HARDCORE — PERMADEATH ATIVADO! Seu avatar foi estilhaçado permanentemente e este slot de save foi travado. Retorne ao título para criar um novo personagem ou trocar de slot.';
      }
      if (reviveBtn) {
        reviveBtn.textContent = 'VOLTAR AO TÍTULO (SLOT PERDIDO)';
      }
    } else {
      if (this.deathDescEl) {
        this.deathDescEl.textContent =
          `Pelo protocolo Lethal Standard, você perdeu ${deathOutcome.lostCol} Col (35%) e retornará à Praça da Fonte em Valbanna. ` +
          `Os inimigos das catacumbas serão restaurados, mas atalhos destravados e segredos permanecem.`;
      }
      if (reviveBtn) {
        reviveBtn.textContent = 'RETORNAR A VALBANNA (LETHAL STANDARD)';
      }
    }
    this.deathOverlayEl?.classList.add('visible');
    this.syncHudImmediate();
  }

  private reviveAtValbanna(): void {
    this.deathOverlayEl?.classList.remove('visible');
    this.playerBody.setPosition(TOWN_SPAWN_X, TOWN_SPAWN_Y);
    this.playerBody.setVelocity(0, 0);
    this.playerState = 'idle';
    this.ironWillUsed = false;
    this.recomputePlayerBuild(true);
    this.spawnAllDungeonEnemies();
    this.updateZonePresence(true);
    this.syncHudImmediate();

    eventBus.emit('ui:notification', {
      message: 'REVIVIDO NA PRAÇA DA FONTE — VILA DE VALBANNA',
      tone: 'info',
    });
  }

  private syncEnemyVisualAndBars(enemy: DungeonEnemy): void {
    const x = enemy.bodyObj.x;
    const y = enemy.bodyObj.y;
    enemy.visual.setPosition(x, y);
    if (enemy.usesSprite) {
      const sprite = enemy.visual as Phaser.GameObjects.Sprite;
      sprite.setFlipX(this.playerBody.x < x);
      if (enemy.aiState === 'exposed') {
        sprite.setTint(0xfde047);
      } else if (enemy.aiState === 'staggered') {
        sprite.setTint(0x7dd3fc);
      } else if (enemy.aiState === 'telegraph') {
        sprite.setTint(enemy.isCrimsonAttack ? 0xf87171 : 0xfbbf24);
      } else {
        sprite.clearTint();
      }
    }

    const isElite = enemy.def.tier === 'elite';
    const barW = isElite ? 64 : 44;
    const barY = y - (isElite ? 44 : 32);
    enemy.statusLabel.setPosition(x, barY - 12);

    const g = enemy.barGfx;
    g.clear();
    // HP Bar
    g.fillStyle(0x0f172a, 0.85);
    g.fillRect(x - barW / 2, barY, barW, 6);
    const hpRatio = Math.max(0, enemy.hp / enemy.maxHp);
    g.fillStyle(isElite ? 0xf59e0b : 0xef4444, 1);
    g.fillRect(x - barW / 2 + 1, barY + 1, (barW - 2) * hpRatio, 4);

    // Poise Bar
    const poiseRatio = Math.max(0, enemy.poise / enemy.maxPoise);
    g.fillStyle(0x38bdf8, 0.85);
    g.fillRect(x - barW / 2 + 1, barY + 6, (barW - 2) * poiseRatio, 2);
  }

  // --- Armadilhas de Espinhos Retráteis ---

  private updateTraps(dtMs: number): void {
    const hasSense = this.hasTrapSense();
    const hasAmbushEvasion = playerBuildStore.isUnlocked('surv-ambush-evasion');
    const warningDuration = hasSense ? 1050 : 680;
    const activeDuration = 820;

    for (const trap of this.traps) {
      if (trap.hitCooldownMs > 0) {
        trap.hitCooldownMs = Math.max(0, trap.hitCooldownMs - dtMs);
      }

      trap.timerMs -= dtMs;
      if (trap.timerMs <= 0) {
        if (trap.state === 'retracted') {
          trap.state = 'warning';
          trap.timerMs = warningDuration;
        } else if (trap.state === 'warning') {
          trap.state = 'triggered';
          trap.timerMs = activeDuration;
        } else {
          trap.state = 'retracted';
          trap.timerMs = Math.max(1200, trap.spec.cooldownMs - warningDuration - activeDuration);
        }
      }

      // Atualizar frame/visual da armadilha
      if (trap.usesSprite) {
        const sprite = trap.visual as Phaser.GameObjects.Sprite;
        const frame = trap.state === 'retracted' ? 0 : trap.state === 'warning' ? 1 : 3;
        sprite.setFrame(frame);
      }

      const g = trap.glowGfx;
      g.clear();
      const distToPlayer = Phaser.Math.Distance.Between(
        this.playerBody.x,
        this.playerBody.y,
        trap.spec.x,
        trap.spec.y
      );

      // Sentido de Armadilhas destaca com contorno âmbar até 180px
      if (hasSense && distToPlayer <= trap.spec.detectableRange) {
        g.lineStyle(2, 0xfacc15, 0.75);
        g.strokeRect(trap.spec.x - 30, trap.spec.y - 30, 60, 60);
      }

      if (trap.state === 'warning') {
        g.fillStyle(0xf59e0b, 0.28);
        g.fillRect(trap.spec.x - 28, trap.spec.y - 28, 56, 56);
        g.lineStyle(2.5, 0xf59e0b, 0.95);
        g.strokeRect(trap.spec.x - 28, trap.spec.y - 28, 56, 56);
      } else if (trap.state === 'triggered') {
        g.fillStyle(0xdc2626, 0.32);
        g.fillRect(trap.spec.x - 28, trap.spec.y - 28, 56, 56);
        g.lineStyle(2.5, 0xef4444, 0.95);
        g.strokeRect(trap.spec.x - 28, trap.spec.y - 28, 56, 56);

        if (distToPlayer <= 34 && trap.hitCooldownMs <= 0 && !this.isPlayerInvulnerable()) {
          trap.hitCooldownMs = 900;
          const trapDmg = hasAmbushEvasion ? Math.floor(trap.spec.damage * 0.5) : trap.spec.damage;
          this.inflictDamageToPlayer(trapDmg, '#f97316');
          this.spawnFloatingText(trap.spec.x, trap.spec.y - 28, 'ARMADILHA!', '#f59e0b');
        }
      }
    }
  }

  private updateCrackedWallHints(): void {
    const hasSense = this.hasTrapSense();
    for (const cw of this.crackedWalls) {
      cw.hintGfx.clear();
      if (cw.destroyed) continue;
      const dist = Phaser.Math.Distance.Between(this.playerBody.x, this.playerBody.y, cw.x, cw.y);
      if (hasSense && dist <= 220) {
        cw.hintGfx.lineStyle(2.5, 0xfacc15, 0.85);
        cw.hintGfx.strokeRect(cw.x - cw.w / 2, cw.y - cw.h / 2, cw.w, cw.h);
      }
    }
  }

  // --- Zonas, Regeneração na Fonte & Interação Contextual ---

  private updateZonePresence(force: boolean): void {
    const px = this.playerBody.x;
    const py = this.playerBody.y;

    let found: DungeonZone | undefined;
    for (const zone of this.floorDef.zones) {
      const b = zone.bounds;
      if (px >= b.x && px <= b.x + b.width && py >= b.y && py <= b.y + b.height) {
        found = zone;
        break;
      }
    }

    if (!found) return;
    if (!force && found.id === this.currentZoneId) return;

    this.currentZoneId = found.id;
    this.inSafeTown = found.type === 'safe_town';
    this.drawAtmosphereOverlay();

    if (this.zoneBannerEl && this.zoneKickerEl && this.zoneNameEl) {
      this.zoneBannerEl.classList.toggle('safe', this.inSafeTown);
      this.zoneKickerEl.textContent = this.inSafeTown
        ? 'ZONA SEGURA — VILA DE VALBANNA'
        : found.isSecret
          ? 'SALA SECRETA • ANDAR 1'
          : 'CATACUMBAS DE VALBANNA • ZONA LETAL';
      this.zoneNameEl.textContent = found.name.toUpperCase();
    }
  }

  private updateSafeTownRegen(dtMs: number): void {
    if (!this.inSafeTown || this.playerState === 'dead') return;
    const distFountain = Phaser.Math.Distance.Between(
      this.playerBody.x,
      this.playerBody.y,
      FOUNTAIN_X,
      FOUNTAIN_Y
    );
    const mult = distFountain <= FOUNTAIN_HEAL_RADIUS ? 1.0 : 0.35;

    const prevHp = this.playerHp;
    this.playerHp = Math.min(this.playerStats.maxHp, this.playerHp + (110 * mult * dtMs) / 1000);
    this.playerStamina = Math.min(this.playerStats.maxStamina, this.playerStamina + (90 * mult * dtMs) / 1000);
    this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + (60 * mult * dtMs) / 1000);

    if (distFountain <= FOUNTAIN_HEAL_RADIUS && prevHp < this.playerStats.maxHp) {
      this.fountainHealAccumMs += dtMs;
      if (this.fountainHealAccumMs >= 600) {
        this.fountainHealAccumMs = 0;
        this.spawnFloatingText(this.playerBody.x, this.playerBody.y - 34, '+HP / SP (FONTE)', '#4ade80');
      }
    }
  }

  private updateInteractables(): void {
    const px = this.playerBody.x;
    const py = this.playerBody.y;
    let best: InteractableCandidate | null = null;
    let bestDist = 92;

    const consider = (candidate: InteractableCandidate, maxDist = 92): void => {
      const d = Phaser.Math.Distance.Between(px, py, candidate.x, candidate.y);
      if (d <= maxDist && d < bestDist) {
        bestDist = d;
        best = candidate;
      }
    };

    // 1. NPCs de Valbanna
    for (const npc of this.npcs) {
      consider({
        id: npc.id,
        x: npc.x,
        y: npc.y,
        prompt: `Falar com ${npc.name} (${npc.title})`,
        onInteract: () => this.openLoreDialogById(npc.id),
      });
    }

    // 2. Quadro de Rumores
    consider({
      id: 'prop-rumor-board',
      x: 256,
      y: 1980,
      prompt: 'Ler Quadro de Rumores de Valbanna',
      onInteract: () => this.openLoreDialogById('prop-rumor-board'),
    });

    // 3. Diários de Exploradores Caídos
    for (const lp of this.lorePickups) {
      consider({
        id: lp.trigger.id,
        x: lp.trigger.x,
        y: lp.trigger.y,
        prompt: `Ler ${lp.trigger.title}`,
        onInteract: () => this.interactLorePickup(lp),
      });
    }

    // 4. Alavancas de Atalho
    for (const sc of this.shortcuts) {
      if (sc.unlocked) continue;
      consider({
        id: sc.spec.id,
        x: sc.spec.leverPosition.x,
        y: sc.spec.leverPosition.y,
        prompt: 'Puxar Alavanca — Destrancar Portão de Atalho',
        onInteract: () => this.unlockShortcut(sc),
      });
    }

    // 5. Baús de Sala Secreta
    for (const chest of this.chests) {
      if (chest.opened) continue;
      consider({
        id: chest.id,
        x: chest.x,
        y: chest.y,
        prompt: `Abrir ${chest.rewardName}`,
        onInteract: () => this.openTreasureChest(chest),
      });
    }

    // 6. Portão Duplo de Cobalto (Chefe do Andar 1)
    consider(
      {
        id: 'prop-boss-portal',
        x: BOSS_PORTAL_X,
        y: BOSS_PORTAL_Y,
        prompt: 'Cruzar o Portão Duplo de Cobalto — Enfrentar Varkul (Chefe)',
        onInteract: () => this.enterBossChamber(),
      },
      115
    );

    this.activeInteractable = best;
    if (this.interactPillEl && this.interactTextEl) {
      if (best) {
        this.interactPillEl.classList.add('visible');
        this.interactTextEl.textContent = (best as InteractableCandidate).prompt;
      } else {
        this.interactPillEl.classList.remove('visible');
      }
    }
  }

  private openLoreDialogById(entryId: string): void {
    const entry = this.loreById.get(entryId);
    if (!entry) return;
    const content: DialogContent = {
      kind: entry.kind,
      name: entry.name,
      title: entry.title,
      lines: entry.lines,
      footer: entry.footer,
    };
    if (entryId === 'npc-blacksmith') {
      content.actionButton = {
        label: 'ABRIR FORJA DE GARRICK',
        onClick: () => rpgMenuOverlay.open('forge'),
      };
    } else if (entryId === 'npc-crystal-merchant') {
      content.actionButton = {
        label: 'ABRIR LOJA DE SERA',
        onClick: () => rpgMenuOverlay.open('shop'),
      };
    }
    this.dialogOverlay?.open(content);
  }

  private interactLorePickup(lp: LorePickupRuntime): void {
    const isNew = !lp.discovered;
    lp.discovered = true;
    this.discoveredLoreIds.add(lp.trigger.id);
    gameSession.discoverLore(lp.trigger.id);
    lp.glowGfx.clear();
    this.updateMetaBar();

    const entry = this.loreById.get(lp.trigger.id);
    const content: DialogContent = entry
      ? {
          kind: entry.kind,
          name: entry.name,
          title: entry.title,
          lines: entry.lines,
          footer: entry.footer,
        }
      : {
          kind: 'diary',
          name: lp.trigger.title,
          title: lp.trigger.author,
          lines: [lp.trigger.body],
        };

    this.dialogOverlay?.open(content, () => {
      if (isNew) {
        eventBus.emit('ui:notification', {
          message: `DIÁRIO REGISTRADO (${this.discoveredLoreIds.size}/${this.floorDef.loreTriggers.length})`,
          tone: 'info',
        });
      }
    });
  }

  private unlockShortcut(sc: ShortcutRuntime): void {
    if (sc.unlocked) return;
    sc.unlocked = true;
    sc.gateCollider.disableBody(true, true);
    sc.leverHandle.setAngle(26);
    sc.leverHandle.setFillStyle(0x4ade80, 1);

    if (sc.usesSprite) {
      const sprite = sc.gateVisual as Phaser.GameObjects.Sprite;
      if (this.anims.exists('prop-iron-gate:loop')) {
        sprite.play('prop-iron-gate:loop');
        this.time.delayedCall(400, () => {
          sprite.anims.stop();
          sprite.setFrame(3);
          sprite.setAlpha(0.35);
        });
      } else {
        sprite.setAlpha(0.3);
      }
    } else {
      sc.gateVisual.setAlpha(0.25);
    }

    this.cameras.main.shake(140, 0.005);
    this.updateMetaBar();
    eventBus.emit('ui:notification', {
      message: 'ATALHO DESBLOQUEADO! PORTÃO DE FERRO PARA VALBANNA ABERTO',
      tone: 'loot',
    });
  }

  private openTreasureChest(chest: TreasureChestRuntime): void {
    if (chest.opened) return;
    chest.opened = true;
    chest.glowGfx.clear();

    if (chest.usesSprite) {
      const sprite = chest.visual as Phaser.GameObjects.Sprite;
      sprite.setFrame(3);
    } else {
      chest.visual.setAlpha(0.55);
    }

    gameSession.grantReward({
      col: chest.colReward,
      skillPoints: chest.skillPointsReward,
      items: [{ itemId: 'mat-cobalt-shard', qty: 1 }],
    });
    this.playerCol = gameSession.getActiveSave().col;
    this.updateMetaBar();

    this.spawnFloatingText(
      chest.x,
      chest.y - 34,
      `+${chest.skillPointsReward} PT HABILIDADE • +${chest.colReward} COL`,
      '#fde047'
    );
    eventBus.emit('ui:notification', {
      message: `${chest.rewardName.toUpperCase()}: +${chest.skillPointsReward} PONTO DE HABILIDADE E +${chest.colReward} COL!`,
      tone: 'loot',
    });
  }

  private enterBossChamber(): void {
    eventBus.emit('ui:notification', {
      message: 'CRUZANDO O PORTÃO DUPLO DE COBALTO — CÂMARA DE VARKUL',
      tone: 'danger',
    });
    this.scene.start('BossScene');
  }

  // --- Helpers Visuais & Sincronização de HUD ---

  private syncPlayerVisual(): void {
    this.playerVisual.setPosition(this.playerBody.x, this.playerBody.y);
    if (this.playerUsesSprite) {
      const sprite = this.playerVisual as Phaser.GameObjects.Sprite;
      sprite.setFlipX(Math.cos(this.facingAngle) < 0);
    } else {
      this.playerVisual.setRotation(this.facingAngle);
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    const label = this.add
      .text(x, y, text, {
        fontSize: '13px',
        fontStyle: 'bold',
        color,
        stroke: '#020617',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.tweens.add({
      targets: label,
      y: y - 34,
      alpha: 0,
      duration: 720,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  private syncHudImmediate(): void {
    const aliveCount = this.enemies.filter((e) => e.aiState !== 'dead').length;
    eventBus.emit('combat:hud-update', {
      hp: this.playerHp,
      maxHp: this.playerStats.maxHp,
      stamina: this.playerStamina,
      maxStamina: this.playerStats.maxStamina,
      sp: this.playerSp,
      maxSp: this.playerStats.maxSp,
      poise: this.playerPoise,
      maxPoise: this.playerStats.maxPoise,
      comboCount: this.comboCounter,
      enemiesRemaining: aliveCount,
      totalEnemies: this.enemies.length,
      isGuardBroken: this.playerState === 'guard_break',
      isPostMotionLock: this.playerState === 'post_motion_lock',
      isBlocking: this.isBlocking,
    });

    const skills: SkillSlotHudState[] = this.activeSkills.map((s) => ({
      id: s.id,
      key: s.key,
      name: s.name,
      spCost: s.spCost,
      cooldownMs: this.skillCooldowns.get(s.id) ?? 0,
      maxCooldownMs: s.cooldownMs,
      auraColor: s.auraHex,
      canAfford: this.playerSp >= s.spCost,
    }));
    eventBus.emit('combat:skill-cooldown', { skills });
  }

  private cleanupScene(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];

    this.hud?.destroy();
    this.hud = null;

    this.dialogOverlay?.destroy();
    this.dialogOverlay = null;

    this.zoneBannerEl?.remove();
    this.zoneBannerEl = null;
    this.metaBarEl?.remove();
    this.metaBarEl = null;
    this.interactPillEl?.remove();
    this.interactPillEl = null;
    this.deathOverlayEl?.remove();
    this.deathOverlayEl = null;
  }
}
