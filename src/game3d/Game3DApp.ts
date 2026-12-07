import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import enemiesJson from '@/data/enemies.json';
import bossesJson from '@/data/bosses.json';
import loreJson from '@/data/lore.json';
import type { BossDefinition, EnemyDefinition } from '@/types/entities';
import type { DerivedStats } from '@/types/combat';

import {
  BLOCK_DAMAGE_MULTIPLIER,
  DEFAULT_PLAYER_ATTRIBUTES,
  DODGE_COOLDOWN_MS,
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

import { CombatHud } from '@/game/ui/CombatHud';
import { BossHud } from '@/game/ui/BossHud';
import { DialogOverlay, type DialogKind } from '@/game/ui/DialogOverlay';
import { skillTreeOverlay } from '@/game/ui/SkillTreeOverlay';
import { rpgMenuOverlay } from '@/game/ui/RpgMenuOverlay';

import { AssetLoader3D } from '@/game3d/AssetLoader3D';
import { ThirdPersonCamera, type CameraObstacleBox } from '@/game3d/ThirdPersonCamera';
import { CombatVfx3D } from '@/game3d/CombatVfx3D';
import {
  buildFloor1World3D,
  type BuiltWorld3D,
  type WorldInteractable3D,
  type WorldObstacleBox,
} from '@/game3d/WorldBuilder3D';

interface LoreEntry {
  id: string;
  kind: DialogKind;
  name: string;
  title: string;
  zoneId: string;
  lines: string[];
  footer?: string;
}

interface RigJoints {
  torso: THREE.Object3D | null;
  head: THREE.Object3D | null;
  cape: THREE.Object3D | null;
  armRight: THREE.Object3D | null;
  armLeft: THREE.Object3D | null;
  legRight: THREE.Object3D | null;
  legLeft: THREE.Object3D | null;
  weaponPivot: THREE.Object3D | null;
}

type PlayerActionType =
  | 'idle'
  | 'light1'
  | 'light2'
  | 'light3'
  | 'heavy'
  | 'skill_slant'
  | 'skill_sonic_leap'
  | 'skill_vorpal'
  | 'dodge'
  | 'post_lock'
  | 'guard_broken'
  | 'dead';

type EnemyState =
  | 'idle'
  | 'chase'
  | 'windup'
  | 'recover'
  | 'staggered'
  | 'exposed'
  | 'guarding'
  | 'phase_transition'
  | 'dead';

interface GroundTelegraphHandle {
  updateProgress: (p: number) => void;
  setPosition: (p: THREE.Vector3) => void;
  dispose: () => void;
}

interface EnemyActor3D {
  uid: string;
  defId: string;
  name: string;
  isBoss: boolean;
  bossTitle?: string;
  root: THREE.Group;
  joints: RigJoints;
  pos: THREE.Vector3;
  spawnPos: THREE.Vector3;
  yaw: number;
  radius: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  poise: number;
  maxPoise: number;
  moveSpeed: number;
  colReward: number;
  expReward: number;
  telegraphMs: number;
  state: EnemyState;
  stateTimer: number;
  stateDuration: number;
  attackCooldown: number;
  lastPoiseHitAt: number;
  activePattern: string;
  isUnblockable: boolean;
  attackRadius: number;
  attackMotionValue: number;
  attackPoiseDamage: number;
  attackHitApplied: boolean;
  telegraph: GroundTelegraphHandle | null;
  leapStart: THREE.Vector3;
  leapTarget: THREE.Vector3;
  // Boss specifics
  bossPhase: 1 | 2 | 3;
  bossSummonedSentinels: boolean;
  auraLight: THREE.PointLight | null;
  // Projected HP bar DOM
  barEl: HTMLDivElement | null;
  barHpEl: HTMLDivElement | null;
  barPoiseEl: HTMLDivElement | null;
  barTagEl: HTMLSpanElement | null;
  animTime: number;
}

interface SkillCooldownState {
  id: string;
  key: string;
  name: string;
  spCost: number;
  cooldownMs: number;
  maxCooldownMs: number;
  auraColor: string;
}

const OVERLAY_3D_STYLE_ID = 'aethelgard-3d-overlay-styles';

const OVERLAY_3D_CSS = `
.a3d-title-backdrop {
  position: fixed;
  inset: 0;
  z-index: 28;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding: 36px 54px;
  background: linear-gradient(90deg, rgba(4, 9, 20, 0.86) 0%, rgba(6, 13, 28, 0.56) 46%, rgba(4, 9, 20, 0.12) 100%);
  pointer-events: auto;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  color: #f8fafc;
}
.a3d-title-backdrop.hidden {
  display: none;
}
.a3d-title-panel {
  width: 470px;
  max-width: 92vw;
  background: linear-gradient(155deg, rgba(10, 20, 42, 0.90), rgba(15, 23, 42, 0.78));
  border: 1px solid rgba(56, 189, 248, 0.58);
  border-left: 4px solid #38bdf8;
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.72), inset 0 0 28px rgba(56, 189, 248, 0.12);
  backdrop-filter: blur(10px);
  padding: 26px 28px 24px;
  clip-path: polygon(0 0, 100% 0, 96.5% 100%, 0 100%);
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.a3d-title-kicker {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 3px;
  color: #38bdf8;
  text-transform: uppercase;
}
.a3d-title-main {
  font-size: 30px;
  font-weight: 900;
  letter-spacing: 1.5px;
  line-height: 1.08;
  color: #f8fafc;
  text-shadow: 0 0 24px rgba(56, 189, 248, 0.45);
}
.a3d-title-sub {
  font-size: 12px;
  color: #94a3b8;
  line-height: 1.45;
}
.a3d-section-label {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2px;
  color: #7dd3fc;
  text-transform: uppercase;
  margin-bottom: 6px;
}
.a3d-slot-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.a3d-slot-btn {
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.32);
  color: #cbd5e1;
  padding: 8px 6px;
  cursor: pointer;
  text-align: left;
  transition: all 140ms ease;
  font-family: inherit;
}
.a3d-slot-btn:hover {
  border-color: rgba(56, 189, 248, 0.75);
  background: rgba(14, 116, 144, 0.22);
}
.a3d-slot-btn.active {
  border-color: #38bdf8;
  background: rgba(14, 165, 233, 0.24);
  box-shadow: inset 0 0 14px rgba(56, 189, 248, 0.25);
  color: #f8fafc;
}
.a3d-slot-btn.dead {
  border-color: rgba(239, 68, 68, 0.75);
  background: rgba(127, 29, 29, 0.28);
  color: #fca5a5;
}
.a3d-slot-num {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1px;
}
.a3d-slot-meta {
  font-size: 10px;
  color: #94a3b8;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.a3d-mode-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.a3d-mode-btn {
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.3);
  color: #cbd5e1;
  padding: 9px 10px;
  cursor: pointer;
  font-size: 11px;
  font-weight: 700;
  text-align: center;
  transition: all 140ms ease;
  font-family: inherit;
}
.a3d-mode-btn.active-standard {
  border-color: #38bdf8;
  background: rgba(14, 165, 233, 0.24);
  color: #e0f2fe;
}
.a3d-mode-btn.active-hardcore {
  border-color: #ef4444;
  background: rgba(185, 28, 28, 0.30);
  color: #fecaca;
}
.a3d-dead-warning {
  padding: 9px 12px;
  border: 1px solid rgba(239, 68, 68, 0.72);
  background: rgba(127, 29, 29, 0.38);
  color: #fecaca;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.a3d-dead-reset-btn {
  background: #dc2626;
  color: #fff;
  border: none;
  padding: 5px 10px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 1px;
  cursor: pointer;
}
.a3d-btn-stack {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.a3d-btn-primary {
  background: linear-gradient(90deg, #0284c7, #0ea5e9, #38bdf8);
  border: 1px solid #7dd3fc;
  color: #031525;
  padding: 13px 16px;
  font-size: 13px;
  font-weight: 900;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  cursor: pointer;
  clip-path: polygon(0 0, 100% 0, 97.5% 100%, 0 100%);
  transition: transform 120ms ease, filter 120ms ease;
  font-family: inherit;
}
.a3d-btn-primary:hover:not(:disabled) {
  filter: brightness(1.12);
  transform: translateX(3px);
}
.a3d-btn-primary:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.a3d-btn-boss {
  background: linear-gradient(90deg, rgba(153, 27, 27, 0.92), rgba(220, 38, 38, 0.85));
  border: 1px solid rgba(248, 113, 113, 0.8);
  color: #fef2f2;
  padding: 11px 16px;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  cursor: pointer;
  clip-path: polygon(0 0, 100% 0, 97.5% 100%, 0 100%);
  transition: transform 120ms ease, filter 120ms ease;
  font-family: inherit;
}
.a3d-btn-boss:hover:not(:disabled) {
  filter: brightness(1.15);
  transform: translateX(3px);
}
.a3d-btn-boss:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.a3d-btn-secondary-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.a3d-btn-secondary {
  background: rgba(15, 23, 42, 0.88);
  border: 1px solid rgba(56, 189, 248, 0.45);
  color: #e0f2fe;
  padding: 9px 10px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.8px;
  cursor: pointer;
  transition: background 120ms ease;
  font-family: inherit;
}
.a3d-btn-secondary:hover {
  background: rgba(14, 116, 144, 0.35);
}
.a3d-controls-hint {
  font-size: 10px;
  color: #94a3b8;
  border-top: 1px solid rgba(148, 163, 184, 0.2);
  padding-top: 10px;
  line-height: 1.55;
}

/* --- Bússola / Objetivo no Topo --- */
.a3d-compass-bar {
  position: fixed;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 16;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 7px 22px 8px;
  background: linear-gradient(180deg, rgba(7, 14, 30, 0.86), rgba(15, 23, 42, 0.65));
  border: 1px solid rgba(56, 189, 248, 0.45);
  border-top: 2px solid #38bdf8;
  clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 100%, 0 100%);
  backdrop-filter: blur(6px);
  min-width: 310px;
  text-align: center;
  transition: opacity 220ms ease;
}
.a3d-compass-bar.hidden {
  opacity: 0;
}
.a3d-compass-zone {
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 2px;
  color: #e0f2fe;
  text-transform: uppercase;
}
.a3d-compass-zone.safe {
  color: #6ee7b7;
}
.a3d-compass-zone.danger {
  color: #fca5a5;
}
.a3d-compass-obj {
  font-size: 10px;
  font-weight: 700;
  color: #94a3b8;
  letter-spacing: 0.7px;
}

/* --- Radar Giratório 3D --- */
.a3d-radar-wrap {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 18;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}
.a3d-radar-wrap.hidden {
  display: none;
}
.a3d-radar-canvas {
  width: 146px;
  height: 146px;
  border-radius: 50%;
  border: 2px solid rgba(56, 189, 248, 0.72);
  box-shadow: 0 0 22px rgba(14, 165, 233, 0.35), inset 0 0 18px rgba(7, 11, 20, 0.85);
  background: rgba(6, 12, 26, 0.82);
}
.a3d-radar-label {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 1.6px;
  color: #7dd3fc;
  text-transform: uppercase;
  text-shadow: 0 1px 6px #000;
}

/* --- Prompt Contextual [F] --- */
.a3d-interact-prompt {
  position: fixed;
  bottom: 152px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 22;
  pointer-events: none;
  display: none;
  align-items: center;
  gap: 10px;
  padding: 9px 18px;
  background: linear-gradient(135deg, rgba(10, 20, 42, 0.94), rgba(15, 23, 42, 0.84));
  border: 1px solid rgba(56, 189, 248, 0.85);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.65), 0 0 16px rgba(56, 189, 248, 0.28);
  clip-path: polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%);
}
.a3d-interact-prompt.visible {
  display: flex;
}
.a3d-interact-key {
  background: #38bdf8;
  color: #031525;
  font-size: 12px;
  font-weight: 900;
  padding: 3px 8px;
  border-radius: 2px;
}
.a3d-interact-text {
  font-size: 13px;
  font-weight: 800;
  color: #f8fafc;
  letter-spacing: 0.4px;
}

/* --- Pointer Lock Hint --- */
.a3d-lock-hint {
  position: fixed;
  bottom: 112px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 15;
  pointer-events: none;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.8px;
  color: rgba(226, 232, 240, 0.82);
  background: rgba(7, 11, 20, 0.62);
  border: 1px solid rgba(148, 163, 184, 0.25);
  padding: 4px 12px;
  border-radius: 999px;
}
.a3d-lock-hint.hidden {
  display: none;
}

/* --- Barras de HP/Postura projetadas de inimigos --- */
.a3d-enemy-bars-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 11;
  overflow: hidden;
}
.a3d-enemy-bar {
  position: absolute;
  left: 0;
  top: 0;
  width: 78px;
  transform: translate(-50%, -100%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  opacity: 0;
  will-change: transform, opacity;
}
.a3d-enemy-bar-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 9px;
  font-weight: 800;
  color: #f8fafc;
  text-shadow: 0 1px 4px #000;
  white-space: nowrap;
}
.a3d-enemy-bar-tag {
  font-size: 8px;
  font-weight: 900;
  padding: 0 3px;
  border-radius: 2px;
  display: none;
}
.a3d-enemy-bar-tag.exposed {
  display: inline-block;
  background: #06b6d4;
  color: #031525;
}
.a3d-enemy-bar-tag.staggered {
  display: inline-block;
  background: #facc15;
  color: #1e293b;
}
.a3d-enemy-hp-track {
  height: 5px;
  background: rgba(7, 11, 20, 0.88);
  border: 1px solid rgba(248, 113, 113, 0.55);
  overflow: hidden;
}
.a3d-enemy-hp-fill {
  height: 100%;
  width: 100%;
  background: linear-gradient(90deg, #dc2626, #f87171);
}
.a3d-enemy-poise-track {
  height: 3px;
  background: rgba(7, 11, 20, 0.88);
  overflow: hidden;
}
.a3d-enemy-poise-fill {
  height: 100%;
  width: 100%;
  background: #facc15;
}
`;

function extractJoints(root: THREE.Object3D): RigJoints {
  return {
    torso: root.getObjectByName('Torso') ?? null,
    head: root.getObjectByName('Head') ?? null,
    cape: root.getObjectByName('Cape') ?? null,
    armRight: root.getObjectByName('ArmRight') ?? null,
    armLeft: root.getObjectByName('ArmLeft') ?? null,
    legRight: root.getObjectByName('LegRight') ?? null,
    legLeft: root.getObjectByName('LegLeft') ?? null,
    weaponPivot: root.getObjectByName('WeaponPivot') ?? null,
  };
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, t);
}

export class Game3DApp {
  private readonly mountEl: HTMLElement;
  private readonly hudRoot: HTMLElement;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly thirdPersonCam: ThirdPersonCamera;
  private readonly assetLoader = new AssetLoader3D();
  private readonly vfx: CombatVfx3D;

  private readonly combatHud = new CombatHud();
  private readonly bossHud = new BossHud();
  private readonly dialogOverlay = new DialogOverlay();

  private readonly enemyDefsMap = new Map<string, EnemyDefinition>();
  private readonly bossDef: BossDefinition;
  private readonly loreMap = new Map<string, LoreEntry>();

  private world!: BuiltWorld3D;
  private cameraObstacles: CameraObstacleBox[] = [];

  // Lighting
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly playerAuraLight: THREE.PointLight;

  // Player state
  private playerRoot!: THREE.Group;
  private playerJoints!: RigJoints;
  private readonly playerPos = new THREE.Vector3(0, 0, 0);
  private readonly playerVel = new THREE.Vector3();
  private playerYaw = Math.PI;
  private readonly playerRadius = 0.48;
  private playerStats: DerivedStats = computeDerivedStats(DEFAULT_PLAYER_ATTRIBUTES);
  private playerHp = 300;
  private playerStamina = 140;
  private playerSp = 60;
  private playerPoise = 65;
  private lastStaminaSpendAt = 0;
  private lastPlayerPoiseHitAt = 0;

  private playerAction: PlayerActionType = 'idle';
  private actionTimer = 0;
  private actionDuration = 0;
  private actionHitApplied = false;
  private comboStep = 0;
  private comboWindowTimer = 0;
  private dodgeCooldown = 0;
  private readonly dodgeDir = new THREE.Vector3(0, 0, -1);
  private readonly skillStartPos = new THREE.Vector3();
  private readonly skillTargetDir = new THREE.Vector3(0, 0, -1);
  private isBlocking = false;
  private blockPressedAt = 0;
  private comboCount = 0;
  private comboDecayTimer = 0;
  private maxComboRun = 0;
  private parriesLanded = 0;
  private enemiesDefeated = 0;
  private combatElapsedMs = 0;
  private playerAnimTime = 0;

  // Sword Skills
  private readonly skillSlots: SkillCooldownState[] = [
    { id: 'skill-slant', key: 'Q', name: 'Slant', spCost: 18, cooldownMs: 0, maxCooldownMs: 3200, auraColor: '#38bdf8' },
    { id: 'skill-sonic-leap', key: 'E', name: 'Sonic Leap', spCost: 28, cooldownMs: 0, maxCooldownMs: 6000, auraColor: '#22d3ee' },
    { id: 'skill-vorpal-strike', key: 'R', name: 'Vorpal Strike', spCost: 36, cooldownMs: 0, maxCooldownMs: 8500, auraColor: '#a855f7' },
  ];

  // Lock-On
  private lockedEnemy: EnemyActor3D | null = null;
  private lockRingMesh!: THREE.Mesh;

  // Enemies & Boss
  private readonly enemies: EnemyActor3D[] = [];
  private bossActor: EnemyActor3D | null = null;
  private bossEncounterActive = false;
  private bossVictoryTriggered = false;
  private bossPillarsBroken = 0;
  private bossStartTimeMs = 0;

  // Screen & Loop state
  private screenMode: 'title' | 'playing' = 'title';
  private titleOrbitAngle = 0.65;
  private hitstopMs = 0;
  private rafId = 0;
  private lastFrameMs = 0;
  private hudSyncAccumulator = 0;
  private currentZoneId = 'zone-valbanna-town';
  private nearestInteractable: WorldInteractable3D | null = null;

  // Input state
  private readonly keys = new Set<string>();
  private detachCameraInput: (() => void) | null = null;
  private readonly unsubscribers: Array<() => void> = [];

  // Custom 3D Overlays
  private titleBackdropEl: HTMLDivElement | null = null;
  private compassBarEl: HTMLDivElement | null = null;
  private compassZoneEl: HTMLDivElement | null = null;
  private compassObjEl: HTMLDivElement | null = null;
  private radarWrapEl: HTMLDivElement | null = null;
  private radarCanvasEl: HTMLCanvasElement | null = null;
  private interactPromptEl: HTMLDivElement | null = null;
  private interactTextEl: HTMLSpanElement | null = null;
  private lockHintEl: HTMLDivElement | null = null;
  private enemyBarsLayerEl: HTMLDivElement | null = null;

  constructor(mountEl: HTMLElement) {
    this.mountEl = mountEl;
    const hudRoot = document.getElementById('hud-root');
    if (!hudRoot) {
      throw new Error('Elemento #hud-root não encontrado.');
    }
    this.hudRoot = hudRoot;

    // Carregar catálogos JSON
    for (const def of (enemiesJson as { enemies: EnemyDefinition[] }).enemies) {
      this.enemyDefsMap.set(def.id, def);
    }
    const bosses = (bossesJson as { bosses: BossDefinition[] }).bosses;
    const firstBoss = bosses[0];
    if (!firstBoss) {
      throw new Error('Definição de chefe ausente em bosses.json');
    }
    this.bossDef = firstBoss;
    for (const entry of (loreJson as { entries: LoreEntry[] }).entries) {
      this.loreMap.set(entry.id, entry);
    }

    // Configurar Renderer 3D AAA
    const width = Math.max(320, mountEl.clientWidth || window.innerWidth);
    const height = Math.max(240, mountEl.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    mountEl.innerHTML = '';
    mountEl.appendChild(this.renderer.domElement);

    // Cena & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1a30);
    this.scene.fog = new THREE.FogExp2(0x0c1a30, 0.014);

    // Câmera 3ª Pessoa
    this.thirdPersonCam = new ThirdPersonCamera(width / height);

    // Pós-processamento com UnrealBloomPass sutil
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.thirdPersonCam.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.45, 0.35, 0.82);
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);

    // Iluminação Anime Cel-Shaded
    this.hemiLight = new THREE.HemisphereLight(0xbbe6ff, 0x1e293b, 0.95);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    this.dirLight.position.set(16, 28, 18);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 2048;
    this.dirLight.shadow.mapSize.height = 2048;
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 90;
    const d = 28;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.playerAuraLight = new THREE.PointLight(0xdbeafe, 2.2, 16);
    this.scene.add(this.playerAuraLight);

    // VFX 3D
    this.vfx = new CombatVfx3D(this.scene, this.hudRoot);

    this.ensureOverlayStyles();
  }

  async start(): Promise<void> {
    await this.assetLoader.loadManifestAndModels();

    // Montar Mundo 3D do Andar 1
    this.world = buildFloor1World3D(this.scene, this.assetLoader);
    this.rebuildCameraObstacles();

    // Instanciar Protagonista 3D oficial (.glb do criador-assets-jogos) na Praça de Valbanna
    this.playerRoot = this.assetLoader.instantiate('hero-swordsman-3d');
    this.playerJoints = extractJoints(this.playerRoot);
    this.playerPos.copy(this.world.valbannaSpawnPos);
    this.playerRoot.position.copy(this.playerPos);
    this.scene.add(this.playerRoot);

    // Anel holográfico de Lock-On
    const lockGeo = new THREE.RingGeometry(0.42, 0.56, 28);
    const lockMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lockRingMesh = new THREE.Mesh(lockGeo, lockMat);
    this.lockRingMesh.visible = false;
    this.scene.add(this.lockRingMesh);

    // Montar HUDs VRMMO existentes
    this.combatHud.mount();
    this.bossHud.mount();
    this.dialogOverlay.mount();
    skillTreeOverlay.ensureMounted();
    rpgMenuOverlay.ensureMounted();

    // Esconder CombatHud enquanto estiver na tela de título
    this.setCombatHudVisible(false);

    // Montar Overlays 3D (Título, Bússola, Radar, Prompt [F], Barras de Inimigos)
    this.mount3DOverlays();

    // Instanciar inimigos das catacumbas + chefe Varkul
    this.spawnAllWorldEnemies();

    // Recalcular atributos do jogador conforme build & equipamentos
    this.recomputePlayerStats(true);

    // Conectar eventos & inputs
    this.bindEvents();
    this.bindInputs();

    // Iniciar loop
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private ensureOverlayStyles(): void {
    if (document.getElementById(OVERLAY_3D_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = OVERLAY_3D_STYLE_ID;
    style.textContent = OVERLAY_3D_CSS;
    document.head.appendChild(style);
  }

  private rebuildCameraObstacles(): void {
    this.cameraObstacles = this.world.obstacles
      .filter((o) => o.active)
      .map((o) => ({
        minX: o.minX,
        maxX: o.maxX,
        minZ: o.minZ,
        maxZ: o.maxZ,
        maxY: o.maxY,
      }));
  }

  private setCombatHudVisible(visible: boolean): void {
    const hudEl = this.hudRoot.querySelector('.sao-hud') as HTMLElement | null;
    if (hudEl) {
      hudEl.style.display = visible ? '' : 'none';
    }
  }

  private mount3DOverlays(): void {
    // Camada de barras de HP projetadas
    const barsLayer = document.createElement('div');
    barsLayer.className = 'a3d-enemy-bars-layer';
    this.hudRoot.appendChild(barsLayer);
    this.enemyBarsLayerEl = barsLayer;

    // Bússola / Objetivo
    const compass = document.createElement('div');
    compass.className = 'a3d-compass-bar hidden';
    compass.innerHTML = `
      <div class="a3d-compass-zone safe" data-zone>VILA DE VALBANNA — ZONA SEGURA</div>
      <div class="a3d-compass-obj" data-obj>Explore as Catacumbas ao Norte para alcançar a Câmara de Varkul</div>
    `;
    this.hudRoot.appendChild(compass);
    this.compassBarEl = compass;
    this.compassZoneEl = compass.querySelector('[data-zone]');
    this.compassObjEl = compass.querySelector('[data-obj]');

    // Radar 3D Giratório
    const radarWrap = document.createElement('div');
    radarWrap.className = 'a3d-radar-wrap hidden';
    const radarCanvas = document.createElement('canvas');
    radarCanvas.className = 'a3d-radar-canvas';
    radarCanvas.width = 146;
    radarCanvas.height = 146;
    const radarLabel = document.createElement('div');
    radarLabel.className = 'a3d-radar-label';
    radarLabel.textContent = 'RADAR TÁTICO • ANDAR 1';
    radarWrap.append(radarCanvas, radarLabel);
    this.hudRoot.appendChild(radarWrap);
    this.radarWrapEl = radarWrap;
    this.radarCanvasEl = radarCanvas;

    // Prompt Contextual [F]
    const prompt = document.createElement('div');
    prompt.className = 'a3d-interact-prompt';
    prompt.innerHTML = `<span class="a3d-interact-key">F</span><span class="a3d-interact-text" data-text>Interagir</span>`;
    this.hudRoot.appendChild(prompt);
    this.interactPromptEl = prompt;
    this.interactTextEl = prompt.querySelector('[data-text]');

    // Hint Pointer Lock
    const lockHint = document.createElement('div');
    lockHint.className = 'a3d-lock-hint hidden';
    lockHint.textContent = 'Clique na tela para travar câmera • TAB/X Lock-On • T Árvore • I Menu RPG • ESC Título';
    this.hudRoot.appendChild(lockHint);
    this.lockHintEl = lockHint;

    // Tela Inicial 3D Cinematográfica Ao Vivo
    const backdrop = document.createElement('div');
    backdrop.className = 'a3d-title-backdrop';
    this.hudRoot.appendChild(backdrop);
    this.titleBackdropEl = backdrop;
    this.renderTitleOverlay();
  }

  private renderTitleOverlay(): void {
    if (!this.titleBackdropEl) return;
    const activeSlot = gameSession.getActiveSlotId();
    const save = gameSession.getActiveSave();
    const slots = gameSession.listSlots();
    const isDead = gameSession.isActiveSlotDead();

    const slotsHtml = slots
      .map(({ slotId, data }) => {
        const isActive = slotId === activeSlot;
        const slotDead = data?.deathMode === 'aincrad_hardcore' && data?.isDead;
        const meta = !data
          ? 'Novo Slot'
          : slotDead
            ? '✝ MORTO (HC)'
            : `Nv.${data.level} • ${data.col} Col`;
        const slotLabel = slotId.replace('slot-', '');
        return `
          <button class="a3d-slot-btn ${isActive ? 'active' : ''} ${slotDead ? 'dead' : ''}" data-slot="${slotId}">
            <div class="a3d-slot-num">SLOT ${slotLabel}</div>
            <div class="a3d-slot-meta">${meta}</div>
          </button>
        `;
      })
      .join('');

    this.titleBackdropEl.innerHTML = `
      <div class="a3d-title-panel">
        <div>
          <div class="a3d-title-kicker">VRMMO • ANDAR 1 • ANIME CEL-SHADED 3D</div>
          <div class="a3d-title-main">AETHELGARD<br/>TORRE DAS CEM LÂMINAS (3D)</div>
          <div class="a3d-title-sub">
            Combate letal em 3ª pessoa inspirado em Aincrad. Apare golpes âmbar no instante exato, esquive de ataques carmesins e sobreviva às Catacumbas de Cobalto.
          </div>
        </div>

        <div>
          <div class="a3d-section-label">Slot de Save Ativo</div>
          <div class="a3d-slot-row">${slotsHtml}</div>
        </div>

        <div>
          <div class="a3d-section-label">Modo de Morte</div>
          <div class="a3d-mode-row">
            <button class="a3d-mode-btn ${save.deathMode === 'lethal_standard' ? 'active-standard' : ''}" data-mode="lethal_standard">
              LETHAL STANDARD<br/><span style="font-size:9px;font-weight:500;opacity:0.8">Perde 35% Col ao morrer</span>
            </button>
            <button class="a3d-mode-btn ${save.deathMode === 'aincrad_hardcore' ? 'active-hardcore' : ''}" data-mode="aincrad_hardcore">
              AINCRAD HARDCORE<br/><span style="font-size:9px;font-weight:500;opacity:0.8">Permadeath definitiva</span>
            </button>
          </div>
        </div>

        ${
          isDead
            ? `<div class="a3d-dead-warning">
                 <span>Slot ${activeSlot} selado por Permadeath Hardcore.</span>
                 <button class="a3d-dead-reset-btn" data-reset-slot>REINICIAR SLOT</button>
               </div>`
            : ''
        }

        <div class="a3d-btn-stack">
          <button class="a3d-btn-primary" data-enter-valbanna ${isDead ? 'disabled' : ''}>
            EXPLORAR ANDAR 1 — VALBANNA
          </button>
          <button class="a3d-btn-boss" data-enter-boss ${isDead ? 'disabled' : ''}>
            ENFRENTAR CHEFE: VARKUL (CÂMARA 3D)
          </button>
          <div class="a3d-btn-secondary-row">
            <button class="a3d-btn-secondary" data-open-tree>ÁRVORE DE HABILIDADES [T]</button>
            <button class="a3d-btn-secondary" data-open-rpg>MENU RPG / SAVE [I]</button>
          </div>
        </div>

        <div class="a3d-controls-hint">
          <b>WASD</b> Mover • <b>Mouse</b> Câmera • <b>LMB/J</b> Combo 3-Hits • <b>K / Shift+LMB</b> Pesado<br/>
          <b>RMB/L</b> Parry Perfeito (140ms) / Bloqueio • <b>Space</b> Esquiva • <b>Q/E/R</b> Sword Skills • <b>Tab/X</b> Lock-On • <b>F</b> Interagir • <b>H/C/V</b> Cristais
        </div>
      </div>
    `;

    // Bind listeners da tela de título
    this.titleBackdropEl.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.slot;
        if (raw !== 'slot-1' && raw !== 'slot-2' && raw !== 'slot-3') return;
        gameSession.selectSlot(raw);
        this.recomputePlayerStats(true);
        this.renderTitleOverlay();
      });
    });

    this.titleBackdropEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode === 'aincrad_hardcore' ? 'aincrad_hardcore' : 'lethal_standard';
        gameSession.setDeathMode(mode);
        this.renderTitleOverlay();
      });
    });

    this.titleBackdropEl.querySelector('[data-reset-slot]')?.addEventListener('click', () => {
      gameSession.resetActiveSlot();
      this.recomputePlayerStats(true);
      this.renderTitleOverlay();
    });

    this.titleBackdropEl.querySelector('[data-enter-valbanna]')?.addEventListener('click', () => {
      this.enterGameplay('valbanna');
    });

    this.titleBackdropEl.querySelector('[data-enter-boss]')?.addEventListener('click', () => {
      this.enterGameplay('boss');
    });

    this.titleBackdropEl.querySelector('[data-open-tree]')?.addEventListener('click', () => {
      eventBus.emit('ui:toggle-skill-tree', { open: true });
    });

    this.titleBackdropEl.querySelector('[data-open-rpg]')?.addEventListener('click', () => {
      eventBus.emit('ui:toggle-rpg-menu', { open: true, tab: 'save' });
    });
  }

  private enterGameplay(destination: 'valbanna' | 'boss'): void {
    if (gameSession.isActiveSlotDead()) return;
    this.screenMode = 'playing';
    this.titleBackdropEl?.classList.add('hidden');
    this.compassBarEl?.classList.remove('hidden');
    this.radarWrapEl?.classList.remove('hidden');
    this.lockHintEl?.classList.remove('hidden');
    this.setCombatHudVisible(true);

    this.recomputePlayerStats(true);
    this.resetPlayerCombatState();

    if (destination === 'boss') {
      this.teleportToBossChamber();
    } else {
      this.playerPos.copy(this.world.valbannaSpawnPos);
      this.playerYaw = Math.PI;
      this.thirdPersonCam.yaw = Math.PI;
      this.bossEncounterActive = false;
      this.bossHud.setBarVisible(false);
      this.spawnAllWorldEnemies();
    }
    this.syncHudImmediate();
  }

  private returnToTitle(): void {
    this.thirdPersonCam.releasePointerLock();
    this.screenMode = 'title';
    this.bossEncounterActive = false;
    this.bossHud.setBarVisible(false);
    this.setCombatHudVisible(false);
    this.compassBarEl?.classList.add('hidden');
    this.radarWrapEl?.classList.add('hidden');
    this.interactPromptEl?.classList.remove('visible');
    this.lockHintEl?.classList.add('hidden');
    this.lockedEnemy = null;
    this.lockRingMesh.visible = false;

    this.playerPos.copy(this.world.valbannaSpawnPos);
    this.playerRoot.position.copy(this.playerPos);
    this.playerAction = 'idle';
    this.titleBackdropEl?.classList.remove('hidden');
    this.renderTitleOverlay();
  }

  private teleportToBossChamber(): void {
    this.playerPos.copy(this.world.bossPlayerEntryPos);
    this.playerPos.y = 0;
    this.playerYaw = Math.PI;
    this.thirdPersonCam.yaw = Math.PI;
    this.playerRoot.position.copy(this.playerPos);
    this.lockedEnemy = null;
    this.lockRingMesh.visible = false;

    // Resetar chefe Varkul caso necessário
    this.spawnAllWorldEnemies();
    this.startBossEncounter();
  }

  private startBossEncounter(): void {
    if (this.bossEncounterActive || !this.bossActor || this.bossActor.state === 'dead') return;
    this.bossEncounterActive = true;
    this.bossVictoryTriggered = false;
    this.bossPillarsBroken = 0;
    this.bossStartTimeMs = performance.now();

    this.bossHud.setBarVisible(true);
    this.bossHud.showEntranceBanner(this.bossDef.name, this.bossDef.title, this.bossDef.totalBars);
    eventBus.emit('boss:entered', {
      bossId: this.bossDef.id,
      name: this.bossDef.name,
      title: this.bossDef.title,
      totalBars: this.bossDef.totalBars,
    });
    this.updateBossHudState();
  }

  private isAnyModalOpen(): boolean {
    return skillTreeOverlay.isOpen() || rpgMenuOverlay.isOpen() || this.dialogOverlay.isOpen();
  }

  private recomputePlayerStats(refillResources = false): void {
    const save = gameSession.getActiveSave();
    const equip = gameSession.getEquipmentBonuses();
    const bonuses = playerBuildStore.getBonuses();

    const prevMaxHp = this.playerStats.maxHp;
    this.playerStats = computeDerivedStats(save.attributes, {
      level: save.level,
      equipHp: bonuses.maxHpFlat,
      equipStamina: bonuses.maxStaminaFlat,
      equipSp: bonuses.maxSpFlat,
      weaponBaseAtk: Math.max(24, equip.atkBonus),
      armorTotalDef: Math.max(18, equip.defBonus),
      passiveCritBonus: bonuses.critRateBonus,
      passiveCritMultBonus: bonuses.critMultBonus,
      atkPercentBonus: bonuses.atkPercent,
      defPercentBonus: bonuses.defPercent,
      maxHpPercentBonus: bonuses.maxHpPercent,
      moveSpeedPercentBonus: bonuses.moveSpeedPercent,
    });

    if (refillResources) {
      this.playerHp = this.playerStats.maxHp;
      this.playerStamina = this.playerStats.maxStamina;
      this.playerSp = Math.max(40, Math.floor(this.playerStats.maxSp * 0.65));
      this.playerPoise = this.playerStats.maxPoise;
    } else {
      const hpDelta = this.playerStats.maxHp - prevMaxHp;
      if (hpDelta > 0) this.playerHp += hpDelta;
      this.playerHp = Math.min(this.playerHp, this.playerStats.maxHp);
      this.playerStamina = Math.min(this.playerStamina, this.playerStats.maxStamina);
      this.playerSp = Math.min(this.playerSp, this.playerStats.maxSp);
      this.playerPoise = Math.min(this.playerPoise, this.playerStats.maxPoise);
    }
  }

  private resetPlayerCombatState(): void {
    this.playerAction = 'idle';
    this.actionTimer = 0;
    this.actionDuration = 0;
    this.actionHitApplied = false;
    this.comboStep = 0;
    this.comboWindowTimer = 0;
    this.dodgeCooldown = 0;
    this.isBlocking = false;
    this.comboCount = 0;
    this.comboDecayTimer = 0;
    this.maxComboRun = 0;
    this.parriesLanded = 0;
    this.enemiesDefeated = 0;
    this.combatElapsedMs = 0;
    for (const s of this.skillSlots) s.cooldownMs = 0;
  }

  private clearEnemies(): void {
    for (const enemy of this.enemies) {
      enemy.telegraph?.dispose();
      this.scene.remove(enemy.root);
      enemy.barEl?.remove();
    }
    this.enemies.length = 0;
    this.bossActor = null;
    this.lockedEnemy = null;
    this.lockRingMesh.visible = false;
  }

  private spawnAllWorldEnemies(): void {
    this.clearEnemies();

    for (const sp of this.world.enemySpawns) {
      const def = this.enemyDefsMap.get(sp.enemyId);
      if (!def) continue;
      this.spawnEnemyActor(def, sp.position.clone(), false);
    }

    // Spawn Chefe Varkul na Câmara do Chefe
    this.bossActor = this.spawnBossActor(this.world.bossSpawnPos.clone());
  }

  private createEnemyBarDom(name: string): {
    barEl: HTMLDivElement;
    barHpEl: HTMLDivElement;
    barPoiseEl: HTMLDivElement;
    barTagEl: HTMLSpanElement;
  } {
    const barEl = document.createElement('div');
    barEl.className = 'a3d-enemy-bar';
    barEl.innerHTML = `
      <div class="a3d-enemy-bar-head">
        <span>${name}</span>
        <span class="a3d-enemy-bar-tag" data-tag></span>
      </div>
      <div class="a3d-enemy-hp-track"><div class="a3d-enemy-hp-fill" data-hp></div></div>
      <div class="a3d-enemy-poise-track"><div class="a3d-enemy-poise-fill" data-poise></div></div>
    `;
    this.enemyBarsLayerEl?.appendChild(barEl);
    return {
      barEl,
      barHpEl: barEl.querySelector('[data-hp]') as HTMLDivElement,
      barPoiseEl: barEl.querySelector('[data-poise]') as HTMLDivElement,
      barTagEl: barEl.querySelector('[data-tag]') as HTMLSpanElement,
    };
  }

  private spawnEnemyActor(def: EnemyDefinition, pos: THREE.Vector3, isSummon: boolean): EnemyActor3D {
    const model = this.assetLoader.instantiate(def.spriteAssetId);
    model.position.copy(pos);
    this.scene.add(model);
    const bar = this.createEnemyBarDom(def.name);

    const actor: EnemyActor3D = {
      uid: `${def.id}-${Math.random().toString(36).slice(2, 8)}`,
      defId: def.id,
      name: def.name,
      isBoss: false,
      root: model,
      joints: extractJoints(model),
      pos: pos.clone(),
      spawnPos: pos.clone(),
      yaw: 0,
      radius: def.tier === 'elite' ? 0.72 : 0.52,
      hp: def.maxHp,
      maxHp: def.maxHp,
      atk: def.atk,
      def: def.def,
      poise: def.poise,
      maxPoise: def.poise,
      moveSpeed: Math.max(2.6, def.moveSpeed / 34),
      colReward: isSummon ? Math.floor(def.colReward * 0.5) : def.colReward,
      expReward: def.expReward,
      telegraphMs: def.telegraphMs,
      state: isSummon ? 'chase' : 'idle',
      stateTimer: 0,
      stateDuration: 0,
      attackCooldown: isSummon ? 0.8 : 0.4 + Math.random() * 0.7,
      lastPoiseHitAt: 0,
      activePattern: 'slash',
      isUnblockable: false,
      attackRadius: def.tier === 'elite' ? 3.2 : 2.3,
      attackMotionValue: def.tier === 'elite' ? 1.15 : 0.9,
      attackPoiseDamage: def.tier === 'elite' ? 36 : 20,
      attackHitApplied: false,
      telegraph: null,
      leapStart: new THREE.Vector3(),
      leapTarget: new THREE.Vector3(),
      bossPhase: 1,
      bossSummonedSentinels: false,
      auraLight: null,
      barEl: bar.barEl,
      barHpEl: bar.barHpEl,
      barPoiseEl: bar.barPoiseEl,
      barTagEl: bar.barTagEl,
      animTime: Math.random() * 10,
    };
    this.enemies.push(actor);
    return actor;
  }

  private spawnBossActor(pos: THREE.Vector3): EnemyActor3D {
    const model = this.assetLoader.instantiate(this.bossDef.spriteAssetId);
    model.position.copy(pos);
    const auraLight = new THREE.PointLight(0x22c55e, 3.2, 11);
    auraLight.position.set(0, 2.2, 0);
    model.add(auraLight);
    this.scene.add(model);

    const totalHp = this.bossDef.phases.reduce((sum, p) => sum + p.hpBarValue, 0);
    const actor: EnemyActor3D = {
      uid: this.bossDef.id,
      defId: this.bossDef.id,
      name: this.bossDef.name,
      isBoss: true,
      bossTitle: this.bossDef.title,
      root: model,
      joints: extractJoints(model),
      pos: pos.clone(),
      spawnPos: pos.clone(),
      yaw: 0,
      radius: 1.05,
      hp: totalHp,
      maxHp: totalHp,
      atk: 138,
      def: 34,
      poise: 180,
      maxPoise: 180,
      moveSpeed: 3.7,
      colReward: 500,
      expReward: 650,
      telegraphMs: 700,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0,
      attackCooldown: 1.1,
      lastPoiseHitAt: 0,
      activePattern: 'axe-slash',
      isUnblockable: false,
      attackRadius: 3.6,
      attackMotionValue: 1.0,
      attackPoiseDamage: 32,
      attackHitApplied: false,
      telegraph: null,
      leapStart: new THREE.Vector3(),
      leapTarget: new THREE.Vector3(),
      bossPhase: 1,
      bossSummonedSentinels: false,
      auraLight,
      barEl: null,
      barHpEl: null,
      barPoiseEl: null,
      barTagEl: null,
      animTime: 0,
    };
    this.enemies.push(actor);
    return actor;
  }

  private bindEvents(): void {
    this.unsubscribers.push(
      eventBus.on('build:changed', () => {
        this.recomputePlayerStats(false);
        this.syncHudImmediate();
      }),
      eventBus.on('session:changed', () => {
        this.recomputePlayerStats(false);
        if (this.screenMode === 'title') {
          this.renderTitleOverlay();
        }
        this.syncHudImmediate();
      }),
      eventBus.on('ui:toggle-skill-tree', ({ open }) => {
        if (open === true || (open === undefined && !skillTreeOverlay.isOpen())) {
          this.thirdPersonCam.releasePointerLock();
        }
      }),
      eventBus.on('ui:toggle-rpg-menu', ({ open }) => {
        if (open === true || (open === undefined && !rpgMenuOverlay.isOpen())) {
          this.thirdPersonCam.releasePointerLock();
        }
      }),
      eventBus.on('combat:use-consumable', ({ itemId }) => {
        this.useConsumableItem(itemId);
      }),
      eventBus.on('combat:action-request', ({ action }) => {
        if (action === 'restart') {
          this.enterGameplay(this.bossEncounterActive ? 'boss' : 'valbanna');
        } else {
          this.returnToTitle();
        }
      })
    );

    this.bossHud.onAction((action) => {
      if (action === 'retry') {
        this.enterGameplay('boss');
      } else if (action === 'valbanna') {
        this.enterGameplay('valbanna');
      } else {
        this.returnToTitle();
      }
    });
  }

  private bindInputs(): void {
    this.detachCameraInput = this.thirdPersonCam.attachInput(
      this.renderer.domElement,
      () => this.screenMode === 'playing' && !this.isAnyModalOpen() && this.playerAction !== 'dead'
    );

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private readonly onResize = (): void => {
    const w = Math.max(320, this.mountEl.clientWidth || window.innerWidth);
    const h = Math.max(240, this.mountEl.clientHeight || window.innerHeight);
    this.thirdPersonCam.camera.aspect = w / h;
    this.thirdPersonCam.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (this.screenMode !== 'playing' || this.isAnyModalOpen() || this.playerAction === 'dead') return;
    if (e.button === 0) {
      if (e.shiftKey) {
        this.tryStartHeavyAttack();
      } else {
        this.tryStartLightAttack();
      }
    } else if (e.button === 2) {
      this.startBlockOrParry();
    }
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.isBlocking = false;
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);

    // Atalhos de UI globais
    if (e.code === 'KeyT' && !this.dialogOverlay.isOpen()) {
      if (rpgMenuOverlay.isOpen()) rpgMenuOverlay.close();
      this.thirdPersonCam.releasePointerLock();
      eventBus.emit('ui:toggle-skill-tree', {});
      return;
    }
    if (e.code === 'KeyI' && !this.dialogOverlay.isOpen()) {
      if (skillTreeOverlay.isOpen()) skillTreeOverlay.close();
      this.thirdPersonCam.releasePointerLock();
      eventBus.emit('ui:toggle-rpg-menu', {});
      return;
    }

    if (this.screenMode !== 'playing' || this.isAnyModalOpen()) return;

    if (e.code === 'Escape' && !this.thirdPersonCam.getPointerLocked()) {
      this.returnToTitle();
      return;
    }

    if (this.playerAction === 'dead') return;

    switch (e.code) {
      case 'KeyJ':
        this.tryStartLightAttack();
        break;
      case 'KeyK':
        this.tryStartHeavyAttack();
        break;
      case 'KeyL':
        this.startBlockOrParry();
        break;
      case 'Space':
        e.preventDefault();
        this.tryStartDodge();
        break;
      case 'KeyQ':
        this.tryStartSwordSkill(0);
        break;
      case 'KeyE':
        this.tryStartSwordSkill(1);
        break;
      case 'KeyR':
        this.tryStartSwordSkill(2);
        break;
      case 'Tab':
      case 'KeyX':
        e.preventDefault();
        this.toggleLockOn();
        break;
      case 'KeyF':
        this.tryInteract();
        break;
      case 'KeyH':
        this.useConsumableItem('item-healing-crystal');
        break;
      case 'KeyC':
        this.useConsumableItem('item-antidote-crystal');
        break;
      case 'KeyV':
        this.useConsumableItem('item-teleport-crystal');
        break;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'KeyL') {
      this.isBlocking = false;
    }
  };

  private canStartOffensiveAction(): boolean {
    return this.playerAction === 'idle';
  }

  private spendStamina(cost: number): boolean {
    if (this.playerStamina < cost) {
      eventBus.emit('ui:notification', { message: 'Stamina insuficiente!', tone: 'warning' });
      return false;
    }
    this.playerStamina = Math.max(0, this.playerStamina - cost);
    this.lastStaminaSpendAt = performance.now();
    return true;
  }

  private faceLockedOrForward(): void {
    if (this.lockedEnemy && this.lockedEnemy.state !== 'dead') {
      const dx = this.lockedEnemy.pos.x - this.playerPos.x;
      const dz = this.lockedEnemy.pos.z - this.playerPos.z;
      this.playerYaw = Math.atan2(dx, dz);
    }
  }

  private tryStartLightAttack(): void {
    if (!this.canStartOffensiveAction()) return;
    const bonuses = playerBuildStore.getBonuses();
    const cost = Math.max(4, Math.floor(STAMINA_COST_LIGHT * (1 - bonuses.lightStaminaDiscount)));
    if (!this.spendStamina(cost)) return;

    this.isBlocking = false;
    this.faceLockedOrForward();
    this.comboStep = this.comboWindowTimer > 0 ? (this.comboStep % 3) + 1 : 1;
    const actionMap: Record<number, PlayerActionType> = { 1: 'light1', 2: 'light2', 3: 'light3' };
    this.playerAction = actionMap[this.comboStep] ?? 'light1';
    this.actionTimer = 0;
    const speedFactor = 1 - Math.min(0.25, bonuses.lightRecoveryReduce);
    this.actionDuration = (this.comboStep === 3 ? 0.36 : 0.28) * speedFactor;
    this.actionHitApplied = false;
    this.comboWindowTimer = 0.72;
  }

  private tryStartHeavyAttack(): void {
    if (!this.canStartOffensiveAction()) return;
    if (!this.spendStamina(STAMINA_COST_HEAVY)) return;

    this.isBlocking = false;
    this.faceLockedOrForward();
    this.playerAction = 'heavy';
    this.actionTimer = 0;
    this.actionDuration = 0.52;
    this.actionHitApplied = false;
  }

  private tryStartSwordSkill(slotIndex: number): void {
    if (!this.canStartOffensiveAction()) return;
    const slot = this.skillSlots[slotIndex];
    if (!slot) return;
    if (slot.cooldownMs > 0) {
      eventBus.emit('ui:notification', { message: `${slot.name} em recarga!`, tone: 'warning' });
      return;
    }
    if (this.playerSp < slot.spCost) {
      eventBus.emit('ui:notification', { message: `SP insuficiente para ${slot.name} (${slot.spCost} SP)`, tone: 'warning' });
      return;
    }

    this.playerSp = Math.max(0, this.playerSp - slot.spCost);
    slot.cooldownMs = slot.maxCooldownMs;
    this.isBlocking = false;
    this.faceLockedOrForward();

    this.skillStartPos.copy(this.playerPos);
    this.skillTargetDir.set(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw)).normalize();
    this.actionTimer = 0;
    this.actionHitApplied = false;

    if (slot.id === 'skill-slant') {
      this.playerAction = 'skill_slant';
      this.actionDuration = 0.36;
      this.playerAuraLight.color.setHex(0x38bdf8);
      this.playerAuraLight.intensity = 6.5;
      this.thirdPersonCam.setFovKick(64);
    } else if (slot.id === 'skill-sonic-leap') {
      this.playerAction = 'skill_sonic_leap';
      this.actionDuration = 0.56;
      this.playerAuraLight.color.setHex(0x22d3ee);
      this.playerAuraLight.intensity = 8.0;
      this.thirdPersonCam.setFovKick(68);
    } else {
      this.playerAction = 'skill_vorpal';
      this.actionDuration = 0.46;
      this.playerAuraLight.color.setHex(0xa855f7);
      this.playerAuraLight.intensity = 8.5;
      this.thirdPersonCam.setFovKick(70);
    }
    eventBus.emit('ui:notification', { message: `SWORD SKILL: ${slot.name.toUpperCase()}!`, tone: 'info' });
  }

  private tryStartDodge(): void {
    if (this.dodgeCooldown > 0) return;
    if (this.playerAction === 'guard_broken' || this.playerAction === 'post_lock' || this.playerAction === 'dodge') return;
    if (!this.spendStamina(STAMINA_COST_DODGE)) return;

    this.isBlocking = false;
    const moveDir = this.getInputMoveDirection();
    if (moveDir.lengthSq() > 0.01) {
      this.dodgeDir.copy(moveDir).normalize();
      this.playerYaw = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
    } else {
      this.dodgeDir.set(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw)).normalize();
    }

    this.playerAction = 'dodge';
    this.actionTimer = 0;
    this.actionDuration = DODGE_DURATION_MS / 1000;
    this.dodgeCooldown = DODGE_COOLDOWN_MS / 1000;
    this.thirdPersonCam.setFovKick(65);
    this.vfx.spawnSlashArc(this.playerPos, this.playerYaw, {
      color: 0x7dd3fc,
      radius: 1.4,
      tilt: 0.0,
      duration: 0.22,
      thickness: 0.25,
    });
  }

  private startBlockOrParry(): void {
    if (this.playerAction !== 'idle') return;
    if (!this.isBlocking) {
      this.isBlocking = true;
      this.blockPressedAt = performance.now();
    }
  }

  private isPlayerInIFrames(): boolean {
    if (this.playerAction !== 'dodge') return false;
    const elapsedMs = this.actionTimer * 1000;
    return elapsedMs >= DODGE_IFRAME_START_MS && elapsedMs <= DODGE_IFRAME_START_MS + DODGE_IFRAMES_MS;
  }

  private isPlayerInPerfectParryWindow(): boolean {
    if (!this.isBlocking) return false;
    const bonuses = playerBuildStore.getBonuses();
    const windowMs = PARRY_WINDOW_MS + bonuses.parryWindowBonusMs;
    return performance.now() - this.blockPressedAt <= windowMs;
  }

  private toggleLockOn(): void {
    if (this.lockedEnemy) {
      this.lockedEnemy = null;
      this.lockRingMesh.visible = false;
      return;
    }

    const camForward = this.thirdPersonCam.getForwardXZ();
    let best: EnemyActor3D | null = null;
    let bestScore = Infinity;

    for (const enemy of this.enemies) {
      if (enemy.state === 'dead') continue;
      const toEnemy = new THREE.Vector3().subVectors(enemy.pos, this.playerPos);
      const dist = toEnemy.length();
      if (dist > 18) continue;
      const dir = toEnemy.clone().normalize();
      const dot = camForward.dot(dir);
      if (dot < 0.15) continue;
      const score = dist * (1.35 - dot * 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = enemy;
      }
    }

    if (best) {
      this.lockedEnemy = best;
      this.lockRingMesh.visible = true;
    }
  }

  private tryInteract(): void {
    const target = this.nearestInteractable;
    if (!target) return;

    if (target.kind === 'npc') {
      this.thirdPersonCam.releasePointerLock();
      if (target.npcAction === 'forge' || target.id === 'npc-blacksmith') {
        eventBus.emit('ui:toggle-rpg-menu', { open: true, tab: 'forge' });
        return;
      }
      if (target.npcAction === 'shop' || target.id === 'npc-crystal-merchant') {
        eventBus.emit('ui:toggle-rpg-menu', { open: true, tab: 'shop' });
        return;
      }
      const lore = this.loreMap.get(target.loreId ?? target.id);
      if (lore) {
        this.dialogOverlay.open({
          kind: lore.kind,
          name: lore.name,
          title: lore.title,
          lines: lore.lines,
          footer: lore.footer,
        });
      }
      return;
    }

    if (target.kind === 'rumor_board' || target.kind === 'diary') {
      this.thirdPersonCam.releasePointerLock();
      const loreId = target.loreId ?? target.id;
      const lore = this.loreMap.get(loreId);
      if (lore) {
        if (target.kind === 'diary') {
          const isNew = gameSession.discoverLore(loreId);
          if (isNew) {
            eventBus.emit('ui:notification', { message: `Lore descoberto: ${lore.name}`, tone: 'loot' });
          }
        }
        this.dialogOverlay.open({
          kind: lore.kind,
          name: lore.name,
          title: lore.title,
          lines: lore.lines,
          footer: lore.footer,
        });
      }
      return;
    }

    if (target.kind === 'chest' && !target.used) {
      target.used = true;
      const rewardCol = target.rewardCol ?? 95;
      const rewardSp = target.rewardSkillPoints ?? 1;
      const rewardItems: Array<{ itemId: string; qty?: number }> = [
        { itemId: 'item-healing-crystal', qty: 1 },
      ];
      if (target.rewardMaterialId) {
        rewardItems.push({ itemId: target.rewardMaterialId, qty: 2 });
      }
      gameSession.grantReward({
        col: rewardCol,
        items: rewardItems,
        skillPoints: rewardSp,
      });
      this.vfx.spawnParrySpark(target.position);
      this.vfx.spawnFloatingText(target.position, `+${rewardCol} COL${rewardSp > 0 ? ` • +${rewardSp} SP` : ''}`, 'parry');
      eventBus.emit('ui:notification', {
        message: `Baú aberto! +${rewardCol} Col${rewardSp > 0 ? `, +${rewardSp} Ponto(s) de Habilidade` : ''}!`,
        tone: 'loot',
      });
      return;
    }

    if (target.kind === 'lever' && !target.used) {
      target.used = true;
      if (target.gateObstacleId) {
        for (const obs of this.world.obstacles) {
          if (obs.id === target.gateObstacleId) {
            obs.active = false;
          }
        }
      }
      if (target.gateMesh) {
        target.gateMesh.visible = false;
      }
      this.rebuildCameraObstacles();
      this.thirdPersonCam.triggerShake(0.28, 0.3);
      eventBus.emit('ui:notification', { message: 'Alavanca puxada! Portão de atalho para Valbanna aberto!', tone: 'info' });
      return;
    }

    if (target.kind === 'boss_gate') {
      this.teleportToBossChamber();
      return;
    }

    if (target.kind === 'ascension_portal') {
      eventBus.emit('ui:notification', {
        message: 'Portal de Ascensão ao Andar 2 selado até derrotar Varkul!',
        tone: 'info',
      });
    }
  }

  private useConsumableItem(itemId: string): void {
    if (this.screenMode !== 'playing' || this.playerAction === 'dead') return;

    if (itemId === 'item-teleport-crystal') {
      if (this.bossEncounterActive || this.currentZoneId === 'zone-boss-chamber') {
        eventBus.emit('ui:notification', {
          message: 'Cristal de Teleporte BLOQUEADO na Câmara do Chefe!',
          tone: 'danger',
        });
        return;
      }
      const res = gameSession.consumeItem(itemId);
      if (!res.success) {
        eventBus.emit('ui:notification', { message: 'Sem Cristal de Teleporte no inventário!', tone: 'warning' });
        return;
      }
      this.playerPos.copy(this.world.valbannaSpawnPos);
      this.playerRoot.position.copy(this.playerPos);
      this.playerHp = this.playerStats.maxHp;
      this.vfx.spawnParrySpark(this.playerPos);
      eventBus.emit('ui:notification', { message: 'Teleportado para a Praça de Valbanna!', tone: 'info' });
      return;
    }

    const res = gameSession.consumeItem(itemId);
    if (!res.success) {
      eventBus.emit('ui:notification', { message: 'Cristal esgotado!', tone: 'warning' });
      return;
    }

    if (itemId === 'item-healing-crystal') {
      const heal = Math.floor(this.playerStats.maxHp * 0.45);
      this.playerHp = Math.min(this.playerStats.maxHp, this.playerHp + heal);
      this.vfx.spawnFloatingText(this.playerPos, `+${heal} HP`, 'heal');
      eventBus.emit('ui:notification', { message: `Cristal de Cura usado (+${heal} HP)`, tone: 'info' });
    } else if (itemId === 'item-antidote-crystal') {
      const heal = Math.floor(this.playerStats.maxHp * 0.15);
      this.playerHp = Math.min(this.playerStats.maxHp, this.playerHp + heal);
      this.vfx.spawnFloatingText(this.playerPos, `PURIFICADO +${heal}`, 'heal');
      eventBus.emit('ui:notification', { message: 'Cristal Antídoto usado! Debuffs removidos.', tone: 'info' });
    }
    this.syncHudImmediate();
  }

  private getInputMoveDirection(): THREE.Vector3 {
    const forward = this.thirdPersonCam.getForwardXZ();
    const right = this.thirdPersonCam.getRightXZ();
    const dir = new THREE.Vector3();
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dir.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dir.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir.sub(right);
    if (dir.lengthSq() > 0.0001) dir.normalize();
    return dir;
  }

  private moveWithSlidingCollision(pos: THREE.Vector3, dx: number, dz: number, radius: number): void {
    // Tenta mover em X
    pos.x += dx;
    for (const obs of this.world.obstacles) {
      if (!obs.active) continue;
      if (this.circleIntersectsBox(pos.x, pos.z, radius, obs)) {
        if (dx > 0) pos.x = obs.minX - radius - 0.002;
        else if (dx < 0) pos.x = obs.maxX + radius + 0.002;
      }
    }

    // Tenta mover em Z
    pos.z += dz;
    for (const obs of this.world.obstacles) {
      if (!obs.active) continue;
      if (this.circleIntersectsBox(pos.x, pos.z, radius, obs)) {
        if (dz > 0) pos.z = obs.minZ - radius - 0.002;
        else if (dz < 0) pos.z = obs.maxZ + radius + 0.002;
      }
    }
  }

  private circleIntersectsBox(cx: number, cz: number, r: number, box: WorldObstacleBox): boolean {
    const closestX = THREE.MathUtils.clamp(cx, box.minX, box.maxX);
    const closestZ = THREE.MathUtils.clamp(cz, box.minZ, box.maxZ);
    const dx = cx - closestX;
    const dz = cz - closestZ;
    return dx * dx + dz * dz < r * r;
  }

  private readonly loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    // Hitstop congela a simulação mantendo a câmera e VFX sutis vivos
    if (this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - rawDt * 1000);
      this.composer.render();
      return;
    }

    if (this.screenMode === 'title') {
      this.updateTitleCamera(rawDt);
      this.animatePlayerJoints(rawDt, 0);
      this.world.updateEnvironment(rawDt, nowMs / 1000, this.playerPos);
      this.composer.render();
      return;
    }

    const paused = this.isAnyModalOpen();
    if (!paused) {
      this.combatElapsedMs += rawDt * 1000;
      this.updatePlayer(rawDt, nowMs);
      this.updateEnemies(rawDt, nowMs);
      this.updateZoneAndInteractables();
      this.world.updateEnvironment(rawDt, nowMs / 1000, this.playerPos);
    }

    // Atualizar câmera 3ª pessoa
    const lockPos = this.lockedEnemy && this.lockedEnemy.state !== 'dead' ? this.lockedEnemy.pos : null;
    if (!lockPos && this.lockedEnemy) {
      this.lockedEnemy = null;
      this.lockRingMesh.visible = false;
    }
    this.thirdPersonCam.update(rawDt, this.playerPos, lockPos, this.cameraObstacles);

    // Atualizar luz direcional para acompanhar o jogador (sombras sempre nítidas!)
    this.dirLight.position.set(this.playerPos.x + 14, 26, this.playerPos.z + 16);
    this.dirLight.target.position.copy(this.playerPos);
    this.dirLight.target.updateMatrixWorld();

    // Atualizar anel de Lock-On
    if (this.lockedEnemy && this.lockRingMesh.visible) {
      this.lockRingMesh.position.set(this.lockedEnemy.pos.x, this.lockedEnemy.pos.y + 1.35, this.lockedEnemy.pos.z);
      this.lockRingMesh.lookAt(this.thirdPersonCam.camera.position);
      this.lockRingMesh.rotation.z += rawDt * 2.5;
    }

    // Atualizar VFX 3D + números de dano projetados
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    this.vfx.update(rawDt, this.thirdPersonCam.camera, w, h);
    this.updateProjectedEnemyBars(w, h);
    this.drawRadar();

    // Pointer lock hint
    if (this.lockHintEl) {
      const showHint = !this.thirdPersonCam.getPointerLocked() && !paused;
      this.lockHintEl.classList.toggle('hidden', !showHint);
    }

    this.hudSyncAccumulator += rawDt;
    if (this.hudSyncAccumulator >= 0.06) {
      this.hudSyncAccumulator = 0;
      this.syncHudImmediate();
    }

    this.composer.render();
  };

  private updateTitleCamera(dt: number): void {
    this.titleOrbitAngle += dt * 0.24;
    const radius = 5.4;
    const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.4, this.playerPos.z);
    this.thirdPersonCam.camera.position.set(
      this.playerPos.x + Math.sin(this.titleOrbitAngle) * radius,
      this.playerPos.y + 2.35,
      this.playerPos.z + Math.cos(this.titleOrbitAngle) * radius
    );
    this.thirdPersonCam.camera.lookAt(target);
  }

  private updatePlayer(dt: number, nowMs: number): void {
    const save = gameSession.getActiveSave();
    const bonuses = playerBuildStore.getBonuses();

    // Cooldowns
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.comboWindowTimer > 0) this.comboWindowTimer = Math.max(0, this.comboWindowTimer - dt);
    if (this.comboDecayTimer > 0) {
      this.comboDecayTimer = Math.max(0, this.comboDecayTimer - dt);
      if (this.comboDecayTimer === 0) this.comboCount = 0;
    }
    for (const s of this.skillSlots) {
      if (s.cooldownMs > 0) s.cooldownMs = Math.max(0, s.cooldownMs - dt * 1000);
    }

    // Regeneração de Stamina, SP e Poise
    if (nowMs - this.lastStaminaSpendAt >= STAMINA_REGEN_DELAY_MS && this.playerAction === 'idle') {
      this.playerStamina = Math.min(
        this.playerStats.maxStamina,
        this.playerStamina + computeStaminaRegenPerSec(save.attributes.agi, this.isBlocking) * dt
      );
    }
    this.playerSp = Math.min(
      this.playerStats.maxSp,
      this.playerSp + computeSpRegenPerSec(save.attributes.foc) * dt
    );
    if (nowMs - this.lastPlayerPoiseHitAt >= POISE_REGEN_DELAY_MS && this.playerPoise < this.playerStats.maxPoise) {
      this.playerPoise = Math.min(
        this.playerStats.maxPoise,
        this.playerPoise + this.playerStats.maxPoise * POISE_REGEN_RATE_RATIO * dt
      );
    }

    // Cura gradual na Zona Segura (Valbanna)
    if (this.currentZoneId === 'zone-valbanna-town' && this.playerAction !== 'dead' && this.playerHp < this.playerStats.maxHp) {
      this.playerHp = Math.min(this.playerStats.maxHp, this.playerHp + this.playerStats.maxHp * 0.08 * dt);
    }

    // Aura light decay
    const baseHeroFill = 2.1;
    if (this.playerAuraLight.intensity > baseHeroFill + 0.05) {
      this.playerAuraLight.intensity = THREE.MathUtils.lerp(this.playerAuraLight.intensity, baseHeroFill, Math.min(1, dt * 6));
    } else {
      this.playerAuraLight.intensity = baseHeroFill;
      this.playerAuraLight.color.setHex(0xdbeafe);
    }
    this.playerAuraLight.position.set(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z);

    if (this.playerAction === 'dead') {
      this.playerRoot.position.copy(this.playerPos);
      return;
    }

    let moveSpeedRatio = 0;

    if (this.playerAction === 'idle') {
      const inputDir = this.getInputMoveDirection();
      const baseSpeed = (this.playerStats.moveSpeed / 36) * (this.isBlocking ? 0.45 : 1.0);
      const targetVx = inputDir.x * baseSpeed;
      const targetVz = inputDir.z * baseSpeed;
      const accel = inputDir.lengthSq() > 0.01 ? 14 : 18;
      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, targetVx, Math.min(1, dt * accel));
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, targetVz, Math.min(1, dt * accel));

      this.moveWithSlidingCollision(this.playerPos, this.playerVel.x * dt, this.playerVel.z * dt, this.playerRadius);
      const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      moveSpeedRatio = Math.min(1, horizSpeed / Math.max(0.1, baseSpeed));

      if (this.lockedEnemy && this.lockedEnemy.state !== 'dead') {
        const desiredYaw = Math.atan2(
          this.lockedEnemy.pos.x - this.playerPos.x,
          this.lockedEnemy.pos.z - this.playerPos.z
        );
        this.playerYaw = lerpAngle(this.playerYaw, desiredYaw, dt * 14);
      } else if (inputDir.lengthSq() > 0.01) {
        const desiredYaw = Math.atan2(inputDir.x, inputDir.z);
        this.playerYaw = lerpAngle(this.playerYaw, desiredYaw, dt * 13);
      }
      this.playerPos.y = 0;
    } else {
      this.actionTimer += dt;
      const progress = Math.min(1, this.actionTimer / Math.max(0.01, this.actionDuration));
      const fwdX = Math.sin(this.playerYaw);
      const fwdZ = Math.cos(this.playerYaw);

      if (this.playerAction === 'dodge') {
        const speed = 13.5 * (1 - progress * 0.35);
        this.moveWithSlidingCollision(this.playerPos, this.dodgeDir.x * speed * dt, this.dodgeDir.z * speed * dt, this.playerRadius);
        this.playerPos.y = Math.sin(progress * Math.PI) * 0.16;
      } else if (this.playerAction === 'light1' || this.playerAction === 'light2' || this.playerAction === 'light3') {
        if (progress < 0.45) {
          const stepSpeed = this.playerAction === 'light3' ? 5.2 : 3.2;
          this.moveWithSlidingCollision(this.playerPos, fwdX * stepSpeed * dt, fwdZ * stepSpeed * dt, this.playerRadius);
        }
        if (!this.actionHitApplied && progress >= 0.36) {
          this.actionHitApplied = true;
          const mv = this.playerAction === 'light3' ? 1.32 : this.playerAction === 'light2' ? 1.08 : 0.95;
          const tilt = this.playerAction === 'light1' ? 0.32 : this.playerAction === 'light2' ? -0.32 : 0.05;
          this.vfx.spawnSlashArc(this.playerPos, this.playerYaw, {
            color: this.playerAction === 'light3' ? 0x38bdf8 : 0xe0f2fe,
            radius: this.playerAction === 'light3' ? 2.45 : 2.15,
            tilt,
            duration: 0.22,
          });
          this.performPlayerMeleeHit(2.65, 1.35, mv, 14, SP_GAIN_LIGHT_HIT, false, bonuses.skillDamagePercent);
        }
      } else if (this.playerAction === 'heavy') {
        if (progress > 0.25 && progress < 0.6) {
          this.moveWithSlidingCollision(this.playerPos, fwdX * 4.4 * dt, fwdZ * 4.4 * dt, this.playerRadius);
        }
        if (!this.actionHitApplied && progress >= 0.48) {
          this.actionHitApplied = true;
          this.vfx.spawnSlashArc(this.playerPos, this.playerYaw, {
            color: 0xfacc15,
            radius: 2.75,
            tilt: 0.65,
            duration: 0.28,
            thickness: 0.55,
          });
          this.thirdPersonCam.triggerShake(0.18, 0.16);
          this.performPlayerMeleeHit(3.0, 1.5, 1.75, 44, SP_GAIN_HEAVY_HIT, false, bonuses.skillDamagePercent);
        }
      } else if (this.playerAction === 'skill_slant') {
        if (progress < 0.6) {
          this.moveWithSlidingCollision(this.playerPos, fwdX * 7.2 * dt, fwdZ * 7.2 * dt, this.playerRadius);
        }
        if (!this.actionHitApplied && progress >= 0.4) {
          this.actionHitApplied = true;
          this.vfx.spawnSlashArc(this.playerPos, this.playerYaw, {
            color: 0x38bdf8,
            radius: 3.1,
            tilt: 0.42,
            duration: 0.30,
            thickness: 0.7,
          });
          this.thirdPersonCam.triggerShake(0.22, 0.18);
          this.performPlayerMeleeHit(3.4, 1.65, 2.05, 36, 0, true, bonuses.skillDamagePercent);
        }
      } else if (this.playerAction === 'skill_sonic_leap') {
        // Salto 3D parabólico + impacto explosivo
        const leapSpeed = 12.2;
        if (progress < 0.78) {
          this.moveWithSlidingCollision(
            this.playerPos,
            this.skillTargetDir.x * leapSpeed * dt,
            this.skillTargetDir.z * leapSpeed * dt,
            this.playerRadius
          );
          this.playerPos.y = Math.sin((progress / 0.78) * Math.PI) * 2.15;
        } else {
          this.playerPos.y = 0;
        }
        if (!this.actionHitApplied && progress >= 0.75) {
          this.actionHitApplied = true;
          this.vfx.spawnSlashArc(this.playerPos, this.playerYaw, {
            color: 0x22d3ee,
            radius: 3.6,
            tilt: 0.0,
            duration: 0.34,
            thickness: 0.85,
          });
          this.vfx.spawnParrySpark(this.playerPos);
          this.thirdPersonCam.triggerShake(0.35, 0.25);
          this.performPlayerMeleeHit(3.9, Math.PI, 2.45, 52, 0, true, bonuses.skillDamagePercent);
        }
      } else if (this.playerAction === 'skill_vorpal') {
        // Dash linear perfurante violeta
        if (progress < 0.72) {
          this.moveWithSlidingCollision(
            this.playerPos,
            this.skillTargetDir.x * 16.5 * dt,
            this.skillTargetDir.z * 16.5 * dt,
            this.playerRadius
          );
        }
        if (!this.actionHitApplied && progress >= 0.38) {
          this.actionHitApplied = true;
          this.vfx.spawnSlashArc(this.playerPos, this.playerYaw, {
            color: 0xa855f7,
            radius: 3.8,
            tilt: 0.08,
            duration: 0.34,
            thickness: 0.78,
          });
          this.thirdPersonCam.triggerShake(0.38, 0.26);
          this.performPlayerMeleeHit(4.3, 1.35, 2.95, 64, 0, true, bonuses.skillDamagePercent);
        }
      }

      if (this.actionTimer >= this.actionDuration) {
        this.playerPos.y = 0;
        const prevAction = this.playerAction;
        if (
          prevAction === 'skill_slant' ||
          prevAction === 'skill_sonic_leap' ||
          prevAction === 'skill_vorpal'
        ) {
          // Post-Motion Lock vulnerável fiel ao GDD!
          this.playerAction = 'post_lock';
          this.actionTimer = 0;
          this.actionDuration = prevAction === 'skill_slant' ? 0.24 : 0.34;
        } else {
          this.playerAction = 'idle';
          this.actionTimer = 0;
        }
      }
    }

    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.y = this.playerYaw;
    this.animatePlayerJoints(dt, moveSpeedRatio);
  }

  private animatePlayerJoints(dt: number, moveSpeedRatio: number): void {
    this.playerAnimTime += dt;
    const j = this.playerJoints;
    const t = this.playerAnimTime;
    const actionP = this.actionDuration > 0 ? Math.min(1, this.actionTimer / this.actionDuration) : 0;

    // Reset suave
    const resetRot = (obj: THREE.Object3D | null, rx = 0, ry = 0, rz = 0): void => {
      if (!obj) return;
      obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, rx, Math.min(1, dt * 16));
      obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, ry, Math.min(1, dt * 16));
      obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, rz, Math.min(1, dt * 16));
    };

    if (this.playerAction === 'idle') {
      if (moveSpeedRatio > 0.08) {
        const stride = Math.sin(t * 11.5) * 0.72 * moveSpeedRatio;
        resetRot(j.torso, 0.16 * moveSpeedRatio, Math.sin(t * 11.5) * 0.12, 0);
        resetRot(j.legLeft, stride, 0, 0);
        resetRot(j.legRight, -stride, 0, 0);
        resetRot(j.armLeft, -stride * 0.8, 0, 0.1);
        resetRot(j.armRight, this.isBlocking ? -1.15 : stride * 0.65, this.isBlocking ? 0.75 : 0, -0.1);
        resetRot(j.cape, 0.35 + moveSpeedRatio * 0.45 + Math.sin(t * 12) * 0.12, 0, 0);
        resetRot(j.weaponPivot, this.isBlocking ? 0.4 : 0, 0, 0);
      } else {
        const breath = Math.sin(t * 2.6) * 0.04;
        resetRot(j.torso, breath, 0, 0);
        resetRot(j.legLeft, 0, 0, 0);
        resetRot(j.legRight, 0, 0, 0);
        resetRot(j.armLeft, breath * 1.5, 0, 0.08);
        resetRot(j.armRight, this.isBlocking ? -1.25 : -0.12 + breath, this.isBlocking ? 0.85 : 0, -0.08);
        resetRot(j.cape, 0.1 + Math.sin(t * 3.1) * 0.07, 0, 0);
        resetRot(j.weaponPivot, this.isBlocking ? 0.55 : 0, 0, 0);
      }
    } else if (this.playerAction === 'dodge') {
      resetRot(j.torso, 0.65, 0, 0);
      resetRot(j.cape, 1.1, 0, 0);
      resetRot(j.legLeft, -0.5, 0, 0);
      resetRot(j.legRight, 0.6, 0, 0);
    } else if (this.playerAction === 'light1') {
      const swing = -1.2 + actionP * 2.6;
      resetRot(j.torso, 0.18, swing * 0.5, 0);
      resetRot(j.armRight, -1.2, swing, -0.45);
      resetRot(j.cape, 0.55, -swing * 0.3, 0);
    } else if (this.playerAction === 'light2') {
      const swing = 1.3 - actionP * 2.7;
      resetRot(j.torso, 0.18, swing * 0.5, 0);
      resetRot(j.armRight, -1.1, swing, 0.45);
      resetRot(j.cape, 0.55, -swing * 0.3, 0);
    } else if (this.playerAction === 'light3' || this.playerAction === 'heavy') {
      const overhead = -2.2 + actionP * 3.1;
      resetRot(j.torso, 0.28 * actionP, 0, 0);
      resetRot(j.armRight, overhead, 0.15, 0);
      resetRot(j.armLeft, overhead * 0.6, -0.2, 0);
      resetRot(j.cape, 0.65, 0, 0);
    } else if (
      this.playerAction === 'skill_slant' ||
      this.playerAction === 'skill_sonic_leap' ||
      this.playerAction === 'skill_vorpal'
    ) {
      const spin = -1.6 + actionP * 3.8;
      resetRot(j.torso, 0.32, spin * 0.45, 0);
      resetRot(j.armRight, -1.45, spin, -0.35);
      resetRot(j.cape, 0.95, 0, 0);
    } else if (this.playerAction === 'post_lock' || this.playerAction === 'guard_broken') {
      resetRot(j.torso, 0.22, 0, Math.sin(t * 18) * 0.08);
      resetRot(j.armRight, 0.3, 0, -0.2);
    }
  }

  private performPlayerMeleeHit(
    range: number,
    halfConeRad: number,
    motionValue: number,
    basePoiseDamage: number,
    spGainOnHit: number,
    isSkill: boolean,
    skillPowerBonus: number
  ): void {
    const save = gameSession.getActiveSave();
    const bonuses = playerBuildStore.getBonuses();
    const forward = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    let anyHit = false;

    for (const enemy of this.enemies) {
      if (enemy.state === 'dead' || enemy.state === 'phase_transition') continue;
      const toEnemy = new THREE.Vector3().subVectors(enemy.pos, this.playerPos);
      toEnemy.y = 0;
      const dist = toEnemy.length();
      if (dist > range + enemy.radius) continue;

      if (halfConeRad < Math.PI - 0.1 && dist > 0.25) {
        const angle = Math.acos(THREE.MathUtils.clamp(forward.dot(toEnemy.clone().normalize()), -1, 1));
        if (angle > halfConeRad) continue;
      }

      const isExposed = enemy.state === 'exposed';
      const isStaggered = enemy.state === 'staggered';
      const isGuarding = enemy.state === 'guarding';

      const result = calculateDamage({
        attackerAtk: this.playerStats.atk,
        attackerStr: save.attributes.str,
        attackerCritRate: this.playerStats.critRate,
        attackerCritMult: this.playerStats.critMult,
        motionValue,
        skillPowerBonus: isSkill ? skillPowerBonus : 0,
        basePoiseDamage,
        poiseDamageMultiplier: 1 + bonuses.poiseDamagePercent,
        targetDef: enemy.def,
        armorPenPercent: bonuses.armorPenPercent,
        targetCurrentPoise: enemy.poise,
        isExposed,
        exposeMultiplier: EXPOSED_MULTIPLIER + bonuses.exposeMultBonus,
        isStaggered,
        isBlocking: isGuarding && !isSkill && motionValue < 1.5,
      });

      enemy.hp = Math.max(0, enemy.hp - result.finalDamage);
      enemy.poise = Math.max(0, enemy.poise - result.poiseDamage);
      enemy.lastPoiseHitAt = performance.now();
      anyHit = true;

      // Knockback leve em inimigos comuns
      if (!enemy.isBoss && dist > 0.05) {
        const kb = toEnemy.normalize().multiplyScalar(isSkill ? 0.85 : 0.35);
        this.moveWithSlidingCollision(enemy.pos, kb.x, kb.z, enemy.radius);
      }

      // Número de dano estilizado
      const style = isExposed ? 'parry' : result.isCrit ? 'crit' : 'normal';
      const label = result.isCrit ? `${result.finalDamage}!` : `${result.finalDamage}`;
      this.vfx.spawnFloatingText(enemy.pos, label, style);

      // Hitstop
      if (enemy.hp <= 0) {
        this.hitstopMs = Math.max(this.hitstopMs, HITSTOP_KILL_MS);
      } else if (isSkill) {
        this.hitstopMs = Math.max(this.hitstopMs, HITSTOP_SKILL_MS);
      } else if (result.isCrit) {
        this.hitstopMs = Math.max(this.hitstopMs, HITSTOP_CRIT_MS);
      }

      // Quebra de postura -> Stagger
      if (result.poiseBroken && enemy.hp > 0 && enemy.state !== 'exposed') {
        enemy.telegraph?.dispose();
        enemy.telegraph = null;
        enemy.state = 'staggered';
        enemy.stateTimer = 0;
        enemy.stateDuration = (enemy.isBoss ? STAGGER_BOSS_DURATION_MS : STAGGER_DURATION_MS) / 1000;
        enemy.poise = enemy.maxPoise;
        this.vfx.spawnFloatingText(enemy.pos, 'QUEBRA DE POSTURA!', 'crit');
      }

      // Se era um chefe, verificar transição de fase ou derrota
      if (enemy.isBoss) {
        this.checkBossPhaseTransition(enemy);
        this.updateBossHudState();
      }

      if (enemy.hp <= 0) {
        this.handleEnemyKilled(enemy);
      }
    }

    // Verificar dano em paredes rachadas secretas
    for (const wall of this.world.crackedWalls) {
      if (wall.broken) continue;
      const distWall = Math.hypot(wall.position.x - this.playerPos.x, wall.position.z - this.playerPos.z);
      if (distWall <= range + 1.4) {
        wall.hp -= isSkill ? 60 : 35;
        this.vfx.spawnFloatingText(wall.position, 'RACHADURA!', 'crit');
        if (wall.hp <= 0) {
          wall.broken = true;
          wall.obstacle.active = false;
          this.scene.remove(wall.mesh);
          this.vfx.spawnPolygonShatter(wall.position, false);
          this.rebuildCameraObstacles();
          this.thirdPersonCam.triggerShake(0.32, 0.25);
          eventBus.emit('ui:notification', { message: 'Parede rachada destruída! Passagem secreta revelada!', tone: 'loot' });
        }
      }
    }

    if (anyHit) {
      this.comboCount += 1;
      this.comboDecayTimer = 4.0;
      this.maxComboRun = Math.max(this.maxComboRun, this.comboCount);
      if (spGainOnHit > 0) {
        this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spGainOnHit);
      }
      this.thirdPersonCam.triggerShake(isSkill ? 0.24 : 0.11, 0.14);
    }
  }

  private checkBossPhaseTransition(boss: EnemyActor3D): void {
    const barHp = 600;
    if (boss.bossPhase === 1 && boss.hp <= barHp * 2 && boss.hp > 0) {
      boss.bossPhase = 2;
      boss.telegraph?.dispose();
      boss.telegraph = null;
      boss.state = 'phase_transition';
      boss.stateTimer = 0;
      boss.stateDuration = 1.4;
      boss.moveSpeed = 3.7 * 1.18;
      boss.auraLight?.color.setHex(0xeab308);
      this.thirdPersonCam.triggerShake(0.42, 0.45);
      this.vfx.spawnParrySpark(boss.pos);
      this.bossHud.showPhaseTransition(2, 'FASE 2 — LÂMINA NODACHI', 'Varkul descarta o escudo e acelera seus cortes de cobalto!');
    } else if (boss.bossPhase === 2 && boss.hp <= barHp && boss.hp > 0) {
      boss.bossPhase = 3;
      boss.telegraph?.dispose();
      boss.telegraph = null;
      boss.state = 'phase_transition';
      boss.stateTimer = 0;
      boss.stateDuration = 1.6;
      boss.moveSpeed = 3.7 * 1.35;
      boss.auraLight?.color.setHex(0xef4444);
      this.thirdPersonCam.triggerShake(0.55, 0.55);
      this.vfx.spawnParrySpark(boss.pos);
      this.bossHud.showPhaseTransition(3, 'FASE 3 — FÚRIA CARMESIM', 'Ataques carmesins INDEFENSÁVEIS! Esquive [Space] e proteja-se!');
    }
  }

  private handleEnemyKilled(enemy: EnemyActor3D): void {
    enemy.state = 'dead';
    enemy.telegraph?.dispose();
    enemy.telegraph = null;
    this.vfx.spawnPolygonShatter(enemy.pos, enemy.isBoss);
    this.scene.remove(enemy.root);
    enemy.barEl?.remove();
    enemy.barEl = null;

    if (this.lockedEnemy === enemy) {
      this.lockedEnemy = null;
      this.lockRingMesh.visible = false;
    }

    this.enemiesDefeated += 1;

    if (enemy.isBoss) {
      this.handleBossDefeated();
    } else {
      const drops: Array<{ itemId: string; qty?: number }> =
        Math.random() < 0.45 ? [{ itemId: 'mat-iron-ore', qty: 1 }] : [];
      gameSession.recordEnemyKill(enemy.defId, enemy.colReward, drops);
      this.vfx.spawnFloatingText(enemy.pos, `+${enemy.colReward} COL`, 'parry');
    }
  }

  private handleBossDefeated(): void {
    if (this.bossVictoryTriggered) return;
    this.bossVictoryTriggered = true;
    this.bossEncounterActive = false;
    this.thirdPersonCam.releasePointerLock();

    const colReward = 500;
    const skillPointsAwarded = 3;
    gameSession.recordBossDefeat(this.bossDef.id, colReward, this.bossDef.lastAttackBonusItemId, [
      { itemId: 'mat-cobalt-shard', qty: 3 },
    ]);
    gameSession.grantReward({ skillPoints: skillPointsAwarded });

    this.bossHud.setBarVisible(false);
    this.bossHud.showVictory({
      bossName: this.bossDef.name,
      bossTitle: this.bossDef.title,
      lastAttackBonusName: 'Casaco da Meia-Noite (Last Attack Bonus)',
      lastAttackBonusStats: '+24 DEF • +15% Esquiva • Exclusivo do Andar 1',
      skillPointsAwarded,
      colReward,
      expReward: 650,
      elapsedMs: performance.now() - this.bossStartTimeMs,
      parriesLanded: this.parriesLanded,
      maxCombo: this.maxComboRun,
      pillarsBroken: this.bossPillarsBroken,
    });
  }

  private updateEnemies(dt: number, nowMs: number): void {
    for (const enemy of this.enemies) {
      if (enemy.state === 'dead') continue;
      enemy.animTime += dt;

      // Poise regen
      if (nowMs - enemy.lastPoiseHitAt >= POISE_REGEN_DELAY_MS && enemy.poise < enemy.maxPoise) {
        enemy.poise = Math.min(enemy.maxPoise, enemy.poise + enemy.maxPoise * POISE_REGEN_RATE_RATIO * dt);
      }

      if (enemy.attackCooldown > 0) {
        enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
      }

      const toPlayer = new THREE.Vector3().subVectors(this.playerPos, enemy.pos);
      toPlayer.y = 0;
      const distToPlayer = toPlayer.length();

      // Chefe só ativa quando bossEncounterActive === true
      if (enemy.isBoss && !this.bossEncounterActive) {
        if (distToPlayer < 16) {
          this.startBossEncounter();
        } else {
          continue;
        }
      }

      if (enemy.state === 'staggered' || enemy.state === 'exposed' || enemy.state === 'phase_transition' || enemy.state === 'guarding') {
        enemy.stateTimer += dt;
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'chase';
          enemy.stateTimer = 0;
        }
        this.animateEnemyJoints(enemy, dt, 0);
        continue;
      }

      if (enemy.state === 'idle') {
        const aggroRange = enemy.isBoss ? 22 : 12.5;
        if (distToPlayer <= aggroRange && this.currentZoneId !== 'zone-valbanna-town') {
          enemy.state = 'chase';
        }
        this.animateEnemyJoints(enemy, dt, 0);
        continue;
      }

      if (enemy.state === 'chase') {
        if (!enemy.isBoss && distToPlayer > 22) {
          enemy.state = 'idle';
          continue;
        }
        const desiredYaw = Math.atan2(toPlayer.x, toPlayer.z);
        enemy.yaw = lerpAngle(enemy.yaw, desiredYaw, dt * 8);

        const attackTriggerRange = enemy.isBoss ? (enemy.bossPhase === 3 ? 8.5 : 4.2) : enemy.attackRadius * 0.92;
        if (distToPlayer <= attackTriggerRange && enemy.attackCooldown <= 0) {
          this.beginEnemyAttack(enemy);
        } else if (distToPlayer > enemy.radius + this.playerRadius + 0.5) {
          const dir = toPlayer.normalize();
          this.moveWithSlidingCollision(
            enemy.pos,
            dir.x * enemy.moveSpeed * dt,
            dir.z * enemy.moveSpeed * dt,
            enemy.radius
          );
          this.animateEnemyJoints(enemy, dt, 1);
        } else {
          this.animateEnemyJoints(enemy, dt, 0);
        }
      } else if (enemy.state === 'windup') {
        enemy.stateTimer += dt;
        const p = Math.min(1, enemy.stateTimer / Math.max(0.05, enemy.stateDuration));
        enemy.telegraph?.updateProgress(p);

        if (enemy.activePattern === 'crimson-leap-slam') {
          // Salto parabólico até o ponto marcado
          enemy.pos.lerpVectors(enemy.leapStart, enemy.leapTarget, p);
          enemy.pos.y = Math.sin(p * Math.PI) * 4.2;
        } else if (enemy.activePattern === 'shield-charge' && p > 0.55) {
          const fwdX = Math.sin(enemy.yaw);
          const fwdZ = Math.cos(enemy.yaw);
          this.moveWithSlidingCollision(enemy.pos, fwdX * 10.5 * dt, fwdZ * 10.5 * dt, enemy.radius);
          enemy.telegraph?.setPosition(enemy.pos);
        } else if (p < 0.65) {
          const desiredYaw = Math.atan2(toPlayer.x, toPlayer.z);
          enemy.yaw = lerpAngle(enemy.yaw, desiredYaw, dt * 5);
        }

        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.pos.y = 0;
          this.resolveEnemyAttackImpact(enemy);
        }
        this.animateEnemyJoints(enemy, dt, 0);
      } else if (enemy.state === 'recover') {
        enemy.stateTimer += dt;
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'chase';
          enemy.stateTimer = 0;
        }
        this.animateEnemyJoints(enemy, dt, 0);
      }

      enemy.root.position.copy(enemy.pos);
      enemy.root.rotation.y = enemy.yaw;
    }

    if (this.bossEncounterActive && this.bossActor && this.bossActor.state !== 'dead') {
      this.updateBossHudState();
    }
  }

  private beginEnemyAttack(enemy: EnemyActor3D): void {
    enemy.state = 'windup';
    enemy.stateTimer = 0;
    enemy.attackHitApplied = false;

    if (enemy.isBoss) {
      // Escolher padrão conforme a fase de Varkul
      if (enemy.bossPhase === 1) {
        const roll = Math.random();
        if (roll < 0.28) {
          enemy.state = 'guarding';
          enemy.stateDuration = 1.6;
          enemy.attackCooldown = 0.8;
          this.vfx.spawnFloatingText(enemy.pos, 'ESCUDO ERGUIDO', 'normal');
          return;
        }
        enemy.activePattern = roll < 0.65 ? 'axe-slash' : 'shield-charge';
        enemy.isUnblockable = false;
        enemy.attackRadius = enemy.activePattern === 'shield-charge' ? 3.2 : 3.8;
        enemy.attackMotionValue = 1.0;
        enemy.attackPoiseDamage = 32;
        enemy.stateDuration = 0.72;
      } else if (enemy.bossPhase === 2) {
        enemy.activePattern = Math.random() < 0.5 ? 'cobalt-shockwave' : 'nodachi-double-combo';
        enemy.isUnblockable = false;
        enemy.attackRadius = enemy.activePattern === 'cobalt-shockwave' ? 5.2 : 3.9;
        enemy.attackMotionValue = 1.15;
        enemy.attackPoiseDamage = 38;
        enemy.stateDuration = 0.62;
      } else {
        // Fase 3 — Fúria Carmesim
        if (!enemy.bossSummonedSentinels) {
          enemy.bossSummonedSentinels = true;
          this.summonBossSentinels(enemy);
        }
        enemy.activePattern = Math.random() < 0.55 ? 'crimson-leap-slam' : 'crimson-whirlwind-360';
        enemy.isUnblockable = true;
        enemy.attackRadius = enemy.activePattern === 'crimson-leap-slam' ? 4.8 : 4.5;
        enemy.attackMotionValue = 1.38;
        enemy.attackPoiseDamage = 54;
        enemy.stateDuration = enemy.activePattern === 'crimson-leap-slam' ? 0.88 : 0.72;
        if (enemy.activePattern === 'crimson-leap-slam') {
          enemy.leapStart.copy(enemy.pos);
          enemy.leapTarget.copy(this.playerPos);
        }
      }
    } else {
      // Inimigos comuns / Elite
      const isCrimson = enemy.defId === 'kobold-executioner' && Math.random() < 0.42;
      enemy.activePattern = isCrimson ? 'crimson-cleave' : 'amber-slash';
      enemy.isUnblockable = isCrimson;
      enemy.attackRadius = enemy.defId === 'kobold-executioner' ? 3.2 : 2.35;
      enemy.attackMotionValue = isCrimson ? 1.25 : 0.9;
      enemy.attackPoiseDamage = isCrimson ? 42 : 22;
      enemy.stateDuration = enemy.telegraphMs / 1000;
    }

    const telegraphPos = enemy.activePattern === 'crimson-leap-slam' ? enemy.leapTarget : enemy.pos;
    enemy.telegraph?.dispose();
    enemy.telegraph = this.vfx.createGroundTelegraph(
      telegraphPos,
      enemy.attackRadius,
      enemy.isUnblockable ? 'crimson' : 'amber'
    );
  }

  private summonBossSentinels(boss: EnemyActor3D): void {
    const sentinelDef = this.enemyDefsMap.get('kobold-sentinel');
    if (!sentinelDef) return;
    const offsets = [new THREE.Vector3(-4.2, 0, 2.5), new THREE.Vector3(4.2, 0, 2.5)];
    for (const off of offsets) {
      const p = boss.pos.clone().add(off);
      this.vfx.spawnParrySpark(p);
      this.spawnEnemyActor(sentinelDef, p, true);
    }
    eventBus.emit('ui:notification', {
      message: 'Varkul invocou 2 Sentinelas Kobold!',
      tone: 'danger',
    });
  }

  private resolveEnemyAttackImpact(enemy: EnemyActor3D): void {
    enemy.telegraph?.dispose();
    enemy.telegraph = null;

    // VFX do golpe inimigo
    this.vfx.spawnSlashArc(enemy.pos, enemy.yaw, {
      color: enemy.isUnblockable ? 0xef4444 : 0xf59e0b,
      radius: enemy.attackRadius,
      tilt: 0.12,
      duration: 0.28,
      thickness: enemy.isBoss ? 0.8 : 0.5,
    });

    // Salto Carmesim de Varkul quebra pilares destrutíveis próximos na arena!
    if (enemy.activePattern === 'crimson-leap-slam') {
      this.thirdPersonCam.triggerShake(0.45, 0.32);
      for (const pillar of this.world.bossPillars) {
        if (pillar.broken) continue;
        if (Math.hypot(pillar.position.x - enemy.pos.x, pillar.position.z - enemy.pos.z) <= enemy.attackRadius + 1.6) {
          pillar.broken = true;
          pillar.obstacle.active = false;
          this.vfx.spawnPolygonShatter(pillar.position, false);
          this.scene.remove(pillar.mesh);
          this.bossPillarsBroken += 1;
          this.rebuildCameraObstacles();
        }
      }
    }

    const dist = Math.hypot(this.playerPos.x - enemy.pos.x, this.playerPos.z - enemy.pos.z);
    if (dist <= enemy.attackRadius + this.playerRadius && this.playerAction !== 'dead') {
      this.applyEnemyHitToPlayer(enemy);
    }

    enemy.state = 'recover';
    enemy.stateTimer = 0;
    enemy.stateDuration = enemy.isBoss ? 0.52 : 0.65;
    enemy.attackCooldown = enemy.isBoss ? (enemy.bossPhase === 3 ? 0.7 : 1.05) : 1.2;
  }

  private applyEnemyHitToPlayer(enemy: EnemyActor3D): void {
    // Esquiva com i-frames
    if (this.isPlayerInIFrames()) {
      this.vfx.spawnFloatingText(this.playerPos, 'ESQUIVA PERFEITA!', 'parry');
      const bonuses = playerBuildStore.getBonuses();
      if (bonuses.evasiveFocusSpGain > 0) {
        this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + bonuses.evasiveFocusSpGain);
      }
      return;
    }

    const bonuses = playerBuildStore.getBonuses();
    const isParry = this.isPlayerInPerfectParryWindow() && !enemy.isUnblockable;

    if (isParry) {
      // PARRY PERFEITO! (0 dano, 0 stamina, hitstop 110ms, faísca, +15 SP, inimigo EXPOSTO 2.2x!)
      const spGain = SP_GAIN_PERFECT_PARRY + bonuses.parrySpBonus;
      this.playerSp = Math.min(this.playerStats.maxSp, this.playerSp + spGain);
      this.playerStamina = Math.min(this.playerStats.maxStamina, this.playerStamina + bonuses.parryStaminaRecover);
      this.parriesLanded += 1;
      this.hitstopMs = HITSTOP_PARRY_MS;
      this.thirdPersonCam.triggerShake(0.32, 0.24);
      this.thirdPersonCam.setFovKick(53);
      this.vfx.spawnParrySpark(this.playerPos);
      this.vfx.spawnFloatingText(enemy.pos, 'PARRY PERFEITO! EXPOSTO 2.2x', 'parry');

      enemy.state = 'exposed';
      enemy.stateTimer = 0;
      enemy.stateDuration = (EXPOSED_DURATION_MS + bonuses.exposeDurationBonusMs) / 1000;

      eventBus.emit('combat:parry-flash', { spGained: spGain, targetName: enemy.name });
      return;
    }

    const save = gameSession.getActiveSave();
    const isEffectiveBlock = this.isBlocking && !enemy.isUnblockable;
    let isGuardBroken = this.playerAction === 'guard_broken';

    if (isEffectiveBlock) {
      const stamCost = computeBlockStaminaCost(enemy.atk * enemy.attackMotionValue, save.attributes.res);
      this.lastStaminaSpendAt = performance.now();
      if (this.playerStamina < stamCost) {
        this.playerStamina = 0;
        this.isBlocking = false;
        isGuardBroken = true;
        this.playerAction = 'guard_broken';
        this.actionTimer = 0;
        this.actionDuration = GUARD_BREAK_DURATION_MS / 1000;
        this.vfx.spawnFloatingText(this.playerPos, 'GUARDA QUEBRADA!', 'enemy');
      } else {
        this.playerStamina -= stamCost;
      }
    }

    const dmgResult = calculateDamage({
      attackerAtk: enemy.atk,
      motionValue: enemy.attackMotionValue,
      basePoiseDamage: enemy.attackPoiseDamage,
      targetDef: this.playerStats.def,
      targetCurrentPoise: this.playerPoise,
      isBlocking: isEffectiveBlock && !isGuardBroken,
      blockDamageMultiplier: Math.max(0.1, BLOCK_DAMAGE_MULTIPLIER - bonuses.blockMitigationBonus),
      isGuardBroken: isGuardBroken || this.playerAction === 'post_lock',
      isUnblockable: enemy.isUnblockable,
    });

    this.playerHp = Math.max(0, this.playerHp - dmgResult.finalDamage);
    this.playerPoise = Math.max(0, this.playerPoise - dmgResult.poiseDamage);
    this.lastPlayerPoiseHitAt = performance.now();
    this.comboCount = 0;
    this.thirdPersonCam.triggerShake(dmgResult.isBlocked ? 0.14 : 0.34, 0.22);

    this.vfx.spawnFloatingText(
      this.playerPos,
      dmgResult.isBlocked ? `BLOQ -${dmgResult.finalDamage}` : `-${dmgResult.finalDamage}`,
      dmgResult.isBlocked ? 'normal' : 'enemy'
    );

    if (this.playerHp <= 0) {
      this.handlePlayerDefeated();
    }
  }

  private handlePlayerDefeated(): void {
    this.playerAction = 'dead';
    this.isBlocking = false;
    this.thirdPersonCam.releasePointerLock();
    this.vfx.spawnPolygonShatter(this.playerPos, true);

    const deathRes = gameSession.handlePlayerDeath();
    if (deathRes.isHardcorePermadeath) {
      eventBus.emit('ui:notification', {
        message: 'AINCRAD HARDCORE — PERMADEATH! Slot selado definitivamente.',
        tone: 'danger',
      });
    } else if (deathRes.lostCol > 0) {
      eventBus.emit('ui:notification', {
        message: `Você caiu! Penalidade Lethal Standard: -${deathRes.lostCol} Col.`,
        tone: 'danger',
      });
    }

    if (this.bossEncounterActive && this.bossActor) {
      this.bossHud.setBarVisible(false);
      this.bossHud.showDefeat({
        bossName: this.bossDef.name,
        phaseReached: this.bossActor.bossPhase,
        bossRemainingHp: this.bossActor.hp,
        bossMaxHp: this.bossActor.maxHp,
        elapsedMs: performance.now() - this.bossStartTimeMs,
        parriesLanded: this.parriesLanded,
      });
    } else {
      eventBus.emit('combat:outcome', {
        outcome: 'defeat',
        elapsedMs: this.combatElapsedMs,
        parriesLanded: this.parriesLanded,
        maxCombo: this.maxComboRun,
        enemiesDefeated: this.enemiesDefeated,
      });
    }
  }

  private animateEnemyJoints(enemy: EnemyActor3D, dt: number, moveRatio: number): void {
    const j = enemy.joints;
    const t = enemy.animTime;
    const lerpRot = (obj: THREE.Object3D | null, rx: number, ry: number, rz: number): void => {
      if (!obj) return;
      obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, rx, Math.min(1, dt * 12));
      obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, ry, Math.min(1, dt * 12));
      obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, rz, Math.min(1, dt * 12));
    };

    if (enemy.state === 'windup') {
      lerpRot(j.torso, -0.22, 0.35, 0);
      lerpRot(j.armRight, -2.1, 0.4, -0.2);
    } else if (enemy.state === 'exposed' || enemy.state === 'staggered') {
      lerpRot(j.torso, 0.32, 0, Math.sin(t * 20) * 0.12);
      lerpRot(j.armRight, 0.4, 0, -0.4);
    } else if (moveRatio > 0.1) {
      const s = Math.sin(t * 9.5) * 0.6;
      lerpRot(j.torso, 0.12, 0, 0);
      lerpRot(j.legLeft, s, 0, 0);
      lerpRot(j.legRight, -s, 0, 0);
      lerpRot(j.armRight, -s * 0.5, 0, 0);
    } else {
      lerpRot(j.torso, Math.sin(t * 2.5) * 0.04, 0, 0);
      lerpRot(j.legLeft, 0, 0, 0);
      lerpRot(j.legRight, 0, 0, 0);
      lerpRot(j.armRight, 0, 0, 0);
    }
  }

  private updateZoneAndInteractables(): void {
    // Determinar zona atual baseada em Z (Valbanna: z >= -10, Catacumbas: -41 <= z < -10, Chefe: z < -41)
    let nextZoneId = 'zone-catacombs';
    let label = 'CATACUMBAS DE COBALTO — ZONA LETAL';
    let objectiveHint = 'Atravesse as galerias, puxe alavancas de atalho e alcance o Portão de Varkul';
    let isSafe = false;

    if (this.playerPos.z >= -10) {
      nextZoneId = 'zone-valbanna-town';
      label = 'VILA DE VALBANNA — ZONA SEGURA';
      objectiveHint = 'Fale com Garrick (Forja), Sera (Loja) ou siga ao Norte para as Catacumbas';
      isSafe = true;
    } else if (this.playerPos.z < -41) {
      nextZoneId = 'zone-boss-chamber';
      label = 'CÂMARA DE VARKUL — CHEFE DO ANDAR 1';
      objectiveHint = this.bossVictoryTriggered
        ? 'Varkul derrotado! Retorne à Vila de Valbanna ou explore o Andar 1'
        : 'Derrote Varkul (3 Barras) • Esquive [Space] dos ataques Carmesins!';
    }

    if (nextZoneId !== this.currentZoneId) {
      this.currentZoneId = nextZoneId;
      this.applyZoneAtmosphere(nextZoneId);
    }

    if (this.compassZoneEl && this.compassObjEl) {
      this.compassZoneEl.textContent = label;
      this.compassZoneEl.className = `a3d-compass-zone ${
        isSafe ? 'safe' : nextZoneId === 'zone-boss-chamber' ? 'danger' : ''
      }`;
      this.compassObjEl.textContent = objectiveHint;
    }

    // Encontrar interagível mais próximo
    let best: WorldInteractable3D | null = null;
    let bestDist = Infinity;
    for (const item of this.world.interactables) {
      if (item.used && (item.kind === 'chest' || item.kind === 'lever')) continue;
      const d = Math.hypot(item.position.x - this.playerPos.x, item.position.z - this.playerPos.z);
      if (d <= item.radius && d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    this.nearestInteractable = best;

    if (this.interactPromptEl && this.interactTextEl) {
      if (best && !this.isAnyModalOpen()) {
        this.interactTextEl.textContent = best.label;
        this.interactPromptEl.classList.add('visible');
      } else {
        this.interactPromptEl.classList.remove('visible');
      }
    }
  }

  private applyZoneAtmosphere(zoneId: string): void {
    if (zoneId === 'zone-valbanna-town') {
      this.scene.background = new THREE.Color(0x5fa8f5);
      this.scene.fog = new THREE.FogExp2(0x7cbcf8, 0.0065);
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x4d7c4f);
      this.hemiLight.intensity = 1.45;
      this.dirLight.intensity = 1.85;
    } else if (zoneId === 'zone-boss-chamber') {
      this.scene.background = new THREE.Color(0x162447);
      this.scene.fog = new THREE.FogExp2(0x162447, 0.009);
      this.hemiLight.color.setHex(0x93c5fd);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 1.25;
      this.dirLight.intensity = 1.55;
    } else {
      this.scene.background = new THREE.Color(0x182542);
      this.scene.fog = new THREE.FogExp2(0x182542, 0.0095);
      this.hemiLight.color.setHex(0xa5b4fc);
      this.hemiLight.groundColor.setHex(0x283556);
      this.hemiLight.intensity = 1.2;
      this.dirLight.intensity = 1.5;
    }
  }

  private updateProjectedEnemyBars(viewportW: number, viewportH: number): void {
    const proj = new THREE.Vector3();
    for (const enemy of this.enemies) {
      if (!enemy.barEl || !enemy.barHpEl || !enemy.barPoiseEl || !enemy.barTagEl) continue;
      if (enemy.state === 'dead') {
        enemy.barEl.style.opacity = '0';
        continue;
      }
      const dist = enemy.pos.distanceTo(this.playerPos);
      if (dist > 22) {
        enemy.barEl.style.opacity = '0';
        continue;
      }
      proj.set(enemy.pos.x, enemy.pos.y + 2.35, enemy.pos.z).project(this.thirdPersonCam.camera);
      if (proj.z > 1) {
        enemy.barEl.style.opacity = '0';
        continue;
      }
      const sx = (proj.x * 0.5 + 0.5) * viewportW;
      const sy = (-proj.y * 0.5 + 0.5) * viewportH;
      enemy.barEl.style.opacity = '1';
      enemy.barEl.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      enemy.barHpEl.style.width = `${Math.max(0, (enemy.hp / enemy.maxHp) * 100)}%`;
      enemy.barPoiseEl.style.width = `${Math.max(0, (enemy.poise / enemy.maxPoise) * 100)}%`;

      if (enemy.state === 'exposed') {
        enemy.barTagEl.className = 'a3d-enemy-bar-tag exposed';
        enemy.barTagEl.textContent = 'EXPOSTO';
      } else if (enemy.state === 'staggered') {
        enemy.barTagEl.className = 'a3d-enemy-bar-tag staggered';
        enemy.barTagEl.textContent = 'STAGGER';
      } else {
        enemy.barTagEl.className = 'a3d-enemy-bar-tag';
        enemy.barTagEl.textContent = '';
      }
    }
  }

  private drawRadar(): void {
    const canvas = this.radarCanvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const range = 28; // metros visíveis no radar
    const scale = (half - 10) / range;
    const camYaw = this.thirdPersonCam.yaw;

    ctx.clearRect(0, 0, size, size);

    // Anéis concêntricos
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;
    for (const r of [half * 0.35, half * 0.68, half - 4]) {
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cone de visão da câmera (apontando para cima no radar giratório)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, half - 6, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    const toRadar = (wx: number, wz: number): { x: number; y: number } | null => {
      const dx = wx - this.playerPos.x;
      const dz = wz - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range) return null;
      // Rotacionar conforme yaw da câmera para o "frente da câmera" ser sempre o topo do radar
      const cos = Math.cos(-camYaw);
      const sin = Math.sin(-camYaw);
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      return { x: half + rx * scale, y: half + rz * scale };
    };

    // Interagíveis (NPCs verde, Baús/Alavancas dourado, Portão Chefe roxo)
    for (const item of this.world.interactables) {
      if (item.used && (item.kind === 'chest' || item.kind === 'lever')) continue;
      const pt = toRadar(item.position.x, item.position.z);
      if (!pt) continue;
      ctx.fillStyle =
        item.kind === 'npc'
          ? '#34d399'
          : item.kind === 'boss_gate'
            ? '#c084fc'
            : '#facc15';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, item.kind === 'boss_gate' ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inimigos
    for (const enemy of this.enemies) {
      if (enemy.state === 'dead') continue;
      const pt = toRadar(enemy.pos.x, enemy.pos.z);
      if (!pt) continue;
      ctx.fillStyle = enemy.isBoss ? '#f43f5e' : '#ef4444';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, enemy.isBoss ? 5.2 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Jogador no centro
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(half, half, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  private updateBossHudState(): void {
    if (!this.bossActor) return;
    const barHpValue = 600;
    const phase = this.bossActor.bossPhase;
    const colorMap: Record<1 | 2 | 3, string> = { 1: '#22c55e', 2: '#eab308', 3: '#ef4444' };
    const nextColorMap: Record<1 | 2 | 3, string | null> = { 1: '#eab308', 2: '#ef4444', 3: null };

    const statusTag =
      this.bossActor.state === 'exposed'
        ? 'exposed'
        : this.bossActor.state === 'staggered'
          ? 'staggered'
          : this.bossActor.state === 'guarding'
            ? 'guarding'
            : this.bossActor.state === 'phase_transition'
              ? 'invulnerable'
              : 'none';

    this.bossHud.updateBossState({
      name: this.bossDef.name,
      title: this.bossDef.title,
      floor: this.bossDef.floor,
      hp: this.bossActor.hp,
      maxHp: this.bossActor.maxHp,
      barHpValue,
      totalBars: this.bossDef.totalBars,
      currentPhase: phase,
      activeBarColor: colorMap[phase],
      nextBarColor: nextColorMap[phase],
      poise: this.bossActor.poise,
      maxPoise: this.bossActor.maxPoise,
      statusTag,
    });
  }

  private syncHudImmediate(): void {
    const aliveEnemies = this.enemies.filter((e) => e.state !== 'dead' && !e.isBoss).length;
    const totalEnemies = this.enemies.filter((e) => !e.isBoss).length;

    eventBus.emit('combat:hud-update', {
      hp: Math.ceil(this.playerHp),
      maxHp: this.playerStats.maxHp,
      stamina: Math.floor(this.playerStamina),
      maxStamina: this.playerStats.maxStamina,
      sp: Math.floor(this.playerSp),
      maxSp: this.playerStats.maxSp,
      poise: Math.floor(this.playerPoise),
      maxPoise: this.playerStats.maxPoise,
      comboCount: this.comboCount,
      enemiesRemaining: aliveEnemies,
      totalEnemies,
      isGuardBroken: this.playerAction === 'guard_broken',
      isPostMotionLock: this.playerAction === 'post_lock',
      isBlocking: this.isBlocking,
    });

    const skillsPayload: SkillSlotHudState[] = this.skillSlots.map((s) => ({
      id: s.id,
      key: s.key,
      name: s.name,
      spCost: s.spCost,
      cooldownMs: s.cooldownMs,
      maxCooldownMs: s.maxCooldownMs,
      auraColor: s.auraColor,
      canAfford: this.playerSp >= s.spCost,
    }));
    eventBus.emit('combat:skill-cooldown', { skills: skillsPayload });
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.detachCameraInput?.();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers.length = 0;

    this.clearEnemies();
    this.vfx.dispose();
    this.combatHud.destroy();
    this.bossHud.destroy();
    this.dialogOverlay.destroy();
    this.titleBackdropEl?.remove();
    this.compassBarEl?.remove();
    this.radarWrapEl?.remove();
    this.interactPromptEl?.remove();
    this.lockHintEl?.remove();
    this.enemyBarsLayerEl?.remove();
    this.renderer.dispose();
  }
}
