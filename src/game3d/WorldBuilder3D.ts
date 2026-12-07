import * as THREE from 'three';
import type { AssetLoader3D } from '@/game3d/AssetLoader3D';
import type { CameraObstacleBox } from '@/game3d/ThirdPersonCamera';
import {
  applyAnimeToonStyle,
  createAnimeToonMaterial,
  createStoneTileTexture,
} from '@/game3d/ToonMaterials';

export interface WorldObstacleBox extends CameraObstacleBox {
  id?: string;
  active: boolean;
}

export type InteractableKind =
  | 'npc'
  | 'rumor_board'
  | 'diary'
  | 'lever'
  | 'chest'
  | 'boss_gate'
  | 'ascension_portal';

export interface WorldInteractable3D {
  id: string;
  kind: InteractableKind;
  label: string;
  position: THREE.Vector3;
  radius: number;
  mesh: THREE.Object3D;
  used: boolean;
  loreId?: string;
  npcAction?: 'forge' | 'shop' | 'lore';
  gateObstacleId?: string;
  gateMesh?: THREE.Object3D;
  rewardCol?: number;
  rewardSkillPoints?: number;
  rewardMaterialId?: string;
}

export interface CrackedWall3D {
  id: string;
  obstacle: WorldObstacleBox;
  mesh: THREE.Object3D;
  hp: number;
  maxHp: number;
  broken: boolean;
  position: THREE.Vector3;
}

export interface BossPillar3D {
  id: string;
  obstacle: WorldObstacleBox;
  mesh: THREE.Object3D;
  hp: number;
  maxHp: number;
  broken: boolean;
  position: THREE.Vector3;
}

export type SpikeTrapState = 'idle' | 'warn' | 'active';

export interface SpikeTrap3D {
  id: string;
  mesh: THREE.Object3D;
  spikesGroup: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  timer: number;
  state: SpikeTrapState;
  warnMesh: THREE.Mesh;
}

export interface EnemySpawn3D {
  id: string;
  enemyId: string;
  zoneId: string;
  position: THREE.Vector3;
  patrolRadius: number;
}

export interface BuiltWorld3D {
  obstacles: WorldObstacleBox[];
  interactables: WorldInteractable3D[];
  crackedWalls: CrackedWall3D[];
  bossPillars: BossPillar3D[];
  traps: SpikeTrap3D[];
  enemySpawns: EnemySpawn3D[];
  bossSpawnPos: THREE.Vector3;
  bossPlayerEntryPos: THREE.Vector3;
  valbannaSpawnPos: THREE.Vector3;
  fountainPos: THREE.Vector3;
  fountainHealRadius: number;
  updateEnvironment: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
}

interface FlickerTorchRef {
  flame: THREE.Object3D;
  baseScaleY: number;
  phase: number;
}

interface FlickerLightRef {
  light: THREE.PointLight;
  baseIntensity: number;
  amplitude: number;
  speed: number;
  phase: number;
}

interface PortalVortexRef {
  outerRing: THREE.Object3D;
  innerRing: THREE.Object3D;
  core: THREE.Object3D;
}

/**
 * Instancia um prop 3D via AssetLoader3D; se o loader retornou o fallback humanoide genérico
 * (por ausência de GLB específico no cache), constrói um fallback procedural anime cel-shaded dedicado.
 */
function instantiatePropOrFallback(
  loader: AssetLoader3D,
  id: string,
  buildFallback: () => THREE.Group
): THREE.Group {
  const loaded = loader.instantiate(id);
  if (loaded.getObjectByName('Torso')) {
    return buildFallback();
  }
  return loaded;
}

/**
 * Cria um rótulo 3D billboard nítido (nome + subtítulo opcional) acima de NPCs e pontos de interesse.
 */
function createBillboardLabel(title: string, subtitle?: string, accentColor = '#38bdf8'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Painel arredondado estilo VRMMO
    ctx.fillStyle = 'rgba(10, 18, 34, 0.82)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    const rx = 24;
    const ry = 18;
    const rw = canvas.width - 48;
    const rh = canvas.height - 36;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 16);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(title, canvas.width / 2, subtitle ? 52 : 64);

    if (subtitle) {
      ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = accentColor;
      ctx.fillText(subtitle, canvas.width / 2, 86);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.4, 0.85, 1);
  return sprite;
}

function createGroundHalo(radius: number, color: THREE.ColorRepresentation): THREE.Mesh {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.72, radius, 32),
    createAnimeToonMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  return ring;
}

function createProceduralFountain(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'prop-valbanna-fountain-3d';

  const stoneMat = createAnimeToonMaterial({ color: 0xcbd5e1 });
  const trimMat = createAnimeToonMaterial({ color: 0x94a3b8 });
  const waterMat = createAnimeToonMaterial({
    color: 0x38bdf8,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.86,
  });

  // Base octogonal externa
  const baseOuter = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.0, 0.75, 8), stoneMat);
  baseOuter.position.y = 0.375;
  baseOuter.castShadow = true;
  baseOuter.receiveShadow = true;
  root.add(baseOuter);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.24, 8, 16), trimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.78;
  root.add(rim);

  // Espelho d'água turquesa
  const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.42, 2.42, 0.14, 16), waterMat);
  waterDisc.position.y = 0.68;
  root.add(waterDisc);

  // Coluna central
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 2.2, 8), stoneMat);
  spire.position.y = 1.4;
  spire.castShadow = true;
  root.add(spire);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.55, 0.42, 8), trimMat);
  bowl.position.y = 2.2;
  bowl.castShadow = true;
  root.add(bowl);

  // Cristal flutuante de cura
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.62, 0),
    createAnimeToonMaterial({
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.75,
    })
  );
  crystal.name = 'FountainCrystal';
  crystal.position.y = 3.45;
  root.add(crystal);

  // Anel orbital do cristal
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.05, 8, 24),
    createAnimeToonMaterial({
      color: 0xa5f3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
    })
  );
  halo.name = 'FountainCrystalRing';
  halo.position.y = 3.45;
  halo.rotation.x = Math.PI * 0.35;
  root.add(halo);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.03 });
  return root;
}

function createProceduralPillar(variant: 'catacombs' | 'boss'): THREE.Group {
  const root = new THREE.Group();
  root.name = 'prop-dungeon-pillar-3d';

  const isBoss = variant === 'boss';
  const shaftColor = isBoss ? 0x24344d : 0x334155;
  const trimColor = isBoss ? 0x1e293b : 0x475569;
  const runeColor = isBoss ? 0x38bdf8 : 0x0ea5e9;

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.65, 2.1),
    createAnimeToonMaterial({ color: trimColor })
  );
  base.position.y = 0.325;
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.86, 5.1, 8),
    createAnimeToonMaterial({ color: shaftColor })
  );
  shaft.position.y = 3.2;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  root.add(shaft);

  const runeBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 0.84, 0.35, 8),
    createAnimeToonMaterial({
      color: runeColor,
      emissive: runeColor,
      emissiveIntensity: isBoss ? 1.5 : 0.7,
    })
  );
  runeBand.position.y = 2.6;
  root.add(runeBand);

  const capital = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.7, 2.2),
    createAnimeToonMaterial({ color: trimColor })
  );
  capital.position.y = 6.0;
  capital.castShadow = true;
  root.add(capital);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.028 });
  return root;
}

function createProceduralPortal(variant: 'boss_gate' | 'ascension'): {
  root: THREE.Group;
  vortex: PortalVortexRef;
} {
  const root = new THREE.Group();
  root.name = 'prop-boss-portal-3d';

  const isAscension = variant === 'ascension';
  const primaryGlow = isAscension ? 0x38bdf8 : 0x2563eb;
  const secondaryGlow = isAscension ? 0x67e8f9 : 0x38bdf8;
  const stoneColor = isAscension ? 0x1e293b : 0x0f172a;

  const stoneMat = createAnimeToonMaterial({ color: stoneColor });
  const trimMat = createAnimeToonMaterial({
    color: secondaryGlow,
    emissive: primaryGlow,
    emissiveIntensity: 1.4,
  });

  // Pilares laterais monumentais
  const pillarGeo = new THREE.BoxGeometry(1.15, 6.2, 1.35);
  const leftPillar = new THREE.Mesh(pillarGeo, stoneMat);
  leftPillar.position.set(-2.7, 3.1, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, stoneMat);
  rightPillar.position.set(2.7, 3.1, 0);
  rightPillar.castShadow = true;
  root.add(leftPillar, rightPillar);

  // Verga superior ornamentada
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.15, 1.55), stoneMat);
  lintel.position.set(0, 6.35, 0);
  lintel.castShadow = true;
  root.add(lintel);

  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), trimMat);
  crest.position.set(0, 7.15, 0.25);
  root.add(crest);

  // Degrau cerimonial
  const step = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.32, 2.4), stoneMat);
  step.position.set(0, 0.16, 0);
  step.receiveShadow = true;
  root.add(step);

  // Anéis giratórios de energia
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, 0.12, 10, 32),
    createAnimeToonMaterial({
      color: secondaryGlow,
      emissive: primaryGlow,
      emissiveIntensity: 1.85,
    })
  );
  outerRing.position.set(0, 3.05, 0.05);
  root.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.55, 0.08, 8, 24),
    createAnimeToonMaterial({
      color: 0xe0f2fe,
      emissive: secondaryGlow,
      emissiveIntensity: 2.0,
    })
  );
  innerRing.position.set(0, 3.05, 0.08);
  root.add(innerRing);

  const core = new THREE.Mesh(
    new THREE.CircleGeometry(1.95, 24),
    createAnimeToonMaterial({
      color: primaryGlow,
      emissive: secondaryGlow,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    })
  );
  core.position.set(0, 3.05, 0.02);
  root.add(core);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.025 });
  return { root, vortex: { outerRing, innerRing, core } };
}

function createTreasureChestMesh(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'prop-treasure-chest-3d';

  const woodMat = createAnimeToonMaterial({ color: 0x78350f });
  const goldMat = createAnimeToonMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
  });
  const gemMat = createAnimeToonMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.8,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 0.92), woodMat);
  body.position.y = 0.36;
  body.castShadow = true;
  root.add(body);

  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.42, 10, 1, false, 0, Math.PI), woodMat);
  lid.rotation.z = Math.PI / 2;
  lid.position.y = 0.72;
  lid.castShadow = true;
  root.add(lid);

  const bandL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 0.98), goldMat);
  bandL.position.set(-0.46, 0.4, 0);
  const bandR = bandL.clone();
  bandR.position.x = 0.46;
  root.add(bandL, bandR);

  const lock = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), gemMat);
  lock.position.set(0, 0.62, 0.49);
  root.add(lock);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.03 });
  return root;
}

function createLeverMesh(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'prop-shortcut-lever-3d';

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.45, 0.85),
    createAnimeToonMaterial({ color: 0x334155 })
  );
  base.position.y = 0.225;
  base.castShadow = true;
  root.add(base);

  const handleGroup = new THREE.Group();
  handleGroup.name = 'LeverHandle';
  handleGroup.position.y = 0.45;
  handleGroup.rotation.z = 0.42;
  root.add(handleGroup);

  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 1.15, 8),
    createAnimeToonMaterial({ color: 0x94a3b8 })
  );
  rod.position.y = 0.55;
  handleGroup.add(rod);

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 8),
    createAnimeToonMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.6,
    })
  );
  orb.position.y = 1.12;
  handleGroup.add(orb);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.03 });
  return root;
}

function createDiaryPedestalMesh(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'prop-diary-pedestal-3d';

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.46, 1.0, 6),
    createAnimeToonMaterial({ color: 0x475569 })
  );
  pedestal.position.y = 0.5;
  pedestal.castShadow = true;
  root.add(pedestal);

  const book = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.1, 0.48),
    createAnimeToonMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
    })
  );
  book.position.y = 1.12;
  book.rotation.x = 0.22;
  root.add(book);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.03 });
  return root;
}

function createRumorBoardMesh(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'prop-rumor-board-3d';

  const woodMat = createAnimeToonMaterial({ color: 0x6b4226 });
  const postGeo = new THREE.BoxGeometry(0.22, 2.7, 0.22);
  const postL = new THREE.Mesh(postGeo, woodMat);
  postL.position.set(-1.3, 1.35, 0);
  postL.castShadow = true;
  const postR = new THREE.Mesh(postGeo, woodMat);
  postR.position.set(1.3, 1.35, 0);
  postR.castShadow = true;
  root.add(postL, postR);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.65, 1.55, 0.16),
    createAnimeToonMaterial({ color: 0x4a2e19 })
  );
  board.position.set(0, 1.8, 0);
  board.castShadow = true;
  root.add(board);

  // Pergaminhos de avisos
  const paperMat = createAnimeToonMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.22 });
  const notes: Array<[number, number, number]> = [
    [-0.75, 2.0, 0.09],
    [0.05, 1.85, 0.09],
    [0.78, 2.05, 0.09],
    [-0.35, 1.42, 0.09],
    [0.52, 1.42, 0.09],
  ];
  for (const [nx, ny, nz] of notes) {
    const note = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.03), paperMat);
    note.position.set(nx, ny, nz);
    root.add(note);
  }

  // Telhadinho + lanterna ciano
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.18, 0.72), woodMat);
  roof.position.set(0, 2.72, 0);
  root.add(roof);

  const lantern = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18, 0),
    createAnimeToonMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.8 })
  );
  lantern.position.set(0, 2.95, 0.25);
  root.add(lantern);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.028 });
  return root;
}

function createStylizedNpcMesh(params: {
  id: string;
  cloakColor: number;
  tunicColor: number;
  accentColor: number;
  hairColor: number;
}): THREE.Group {
  const root = new THREE.Group();
  root.name = params.id;

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.42, 1.05, 8),
    createAnimeToonMaterial({ color: params.tunicColor })
  );
  torso.position.y = 1.05;
  torso.castShadow = true;
  root.add(torso);

  const sash = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.12, 0.56),
    createAnimeToonMaterial({
      color: params.accentColor,
      emissive: params.accentColor,
      emissiveIntensity: 0.65,
    })
  );
  sash.position.y = 1.2;
  root.add(sash);

  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 1.08, 0.1),
    createAnimeToonMaterial({ color: params.cloakColor })
  );
  cape.position.set(0, 1.0, -0.28);
  cape.castShadow = true;
  root.add(cape);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 12, 10),
    createAnimeToonMaterial({ color: 0xfde6d2 })
  );
  head.position.y = 1.82;
  head.castShadow = true;
  root.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    createAnimeToonMaterial({ color: params.hairColor })
  );
  hair.position.set(0, 1.87, -0.02);
  root.add(hair);

  const legGeo = new THREE.CylinderGeometry(0.11, 0.1, 0.6, 6);
  const legMat = createAnimeToonMaterial({ color: 0x0f172a });
  const legL = new THREE.Mesh(legGeo, legMat);
  legL.position.set(-0.14, 0.3, 0);
  const legR = new THREE.Mesh(legGeo, legMat);
  legR.position.set(0.14, 0.3, 0);
  root.add(legL, legR);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.032 });
  return root;
}

function createAnimeTree(scale = 1): THREE.Group {
  const root = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26 * scale, 0.42 * scale, 2.4 * scale, 7),
    createAnimeToonMaterial({ color: 0x6b4226 })
  );
  trunk.position.y = 1.2 * scale;
  trunk.castShadow = true;
  root.add(trunk);

  const leafColors = [0x15803d, 0x16a34a, 0x22c55e];
  const tiers: Array<[number, number, number]> = [
    [2.7 * scale, 1.75 * scale, 0],
    [3.85 * scale, 1.38 * scale, 1],
    [4.75 * scale, 0.95 * scale, 2],
  ];
  for (const [y, r, ci] of tiers) {
    const crown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(r, 0),
      createAnimeToonMaterial({ color: leafColors[ci] ?? 0x16a34a })
    );
    crown.position.y = y;
    crown.castShadow = true;
    root.add(crown);
  }
  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.028 });
  return root;
}

function createWallTorchMesh(cobalt = false): { group: THREE.Group; flame: THREE.Mesh } {
  const group = new THREE.Group();

  const bracket = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.42, 0.14),
    createAnimeToonMaterial({ color: 0x1e293b })
  );
  group.add(bracket);

  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.65, 6),
    createAnimeToonMaterial({ color: 0x78350f })
  );
  stick.position.set(0, 0.2, 0.24);
  stick.rotation.x = 0.35;
  group.add(stick);

  const flameColor = cobalt ? 0x38bdf8 : 0xfb923c;
  const flameEmissive = cobalt ? 0x0ea5e9 : 0xf97316;
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.46, 6),
    createAnimeToonMaterial({
      color: flameColor,
      emissive: flameEmissive,
      emissiveIntensity: 2.2,
    })
  );
  flame.position.set(0, 0.56, 0.36);
  group.add(flame);

  return { group, flame };
}

function createSpikeTrap3D(id: string, x: number, z: number, radius: number, phaseOffset: number): SpikeTrap3D {
  const root = new THREE.Group();
  root.position.set(x, 0, z);

  // Grade metálica embutida no piso
  const grate = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 1.8, 0.08, radius * 1.8),
    createAnimeToonMaterial({ color: 0x1e293b })
  );
  grate.position.y = 0.04;
  grate.receiveShadow = true;
  root.add(grate);

  // Halo de aviso (âmbar no warn, carmesim no active)
  const warnMesh = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.78, radius * 0.98, 28),
    createAnimeToonMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    })
  );
  warnMesh.rotation.x = -Math.PI / 2;
  warnMesh.position.y = 0.09;
  root.add(warnMesh);

  // Grupo de 9 espinhos 3D metálicos
  const spikesGroup = new THREE.Group();
  spikesGroup.position.y = -0.6;
  root.add(spikesGroup);

  const spikeGeo = new THREE.ConeGeometry(0.17, 0.85, 6);
  const spikeMat = createAnimeToonMaterial({
    color: 0xe2e8f0,
    emissive: 0x64748b,
    emissiveIntensity: 0.3,
  });
  const offsets = [-radius * 0.52, 0, radius * 0.52];
  for (const ox of offsets) {
    for (const oz of offsets) {
      const spike = new THREE.Mesh(spikeGeo, spikeMat);
      spike.position.set(ox, 0.42, oz);
      spike.castShadow = true;
      spikesGroup.add(spike);
    }
  }

  return {
    id,
    mesh: root,
    spikesGroup,
    position: new THREE.Vector3(x, 0, z),
    radius,
    timer: phaseOffset,
    state: 'idle',
    warnMesh,
  };
}

function createIronGateMesh(width: number, height: number, depth: number): THREE.Group {
  const root = new THREE.Group();
  const ironMat = createAnimeToonMaterial({ color: 0x334155 });
  const runeMat = createAnimeToonMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 1.2,
  });

  const isAlongZ = depth > width;
  const span = isAlongZ ? depth : width;
  const barCount = Math.max(4, Math.floor(span / 0.85));

  for (let i = 0; i < barCount; i++) {
    const t = -span / 2 + 0.4 + (i / Math.max(1, barCount - 1)) * (span - 0.8);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, height, 6), ironMat);
    bar.position.set(isAlongZ ? 0 : t, height / 2, isAlongZ ? t : 0);
    bar.castShadow = true;
    root.add(bar);
  }

  // Travessas horizontais
  for (const hy of [1.2, height * 0.5, height - 0.8]) {
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(isAlongZ ? 0.28 : span, 0.22, isAlongZ ? span : 0.28),
      ironMat
    );
    cross.position.y = hy;
    root.add(cross);
  }

  // Selo rúnico central
  const seal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), runeMat);
  seal.position.y = height * 0.46;
  root.add(seal);

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.02 });
  return root;
}

function createCrackedWallMesh(width: number, height: number, depth: number): THREE.Group {
  const root = new THREE.Group();
  const rockMat = createAnimeToonMaterial({ color: 0x3b475c });
  const crackMat = createAnimeToonMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.55,
  });

  const mainSlab = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), rockMat);
  mainSlab.position.y = height / 2;
  mainSlab.castShadow = true;
  mainSlab.receiveShadow = true;
  root.add(mainSlab);

  // Rachaduras luminosas visíveis dos dois lados
  const isAlongZ = depth > width;
  for (let i = 0; i < 3; i++) {
    const crack = new THREE.Mesh(
      new THREE.BoxGeometry(isAlongZ ? width + 0.12 : 0.16, 2.2, isAlongZ ? 0.16 : depth + 0.12),
      crackMat
    );
    const offset = (i - 1) * 1.45;
    crack.position.set(isAlongZ ? 0 : offset, 2.4 + (i % 2) * 0.8, isAlongZ ? offset : 0);
    crack.rotation.set(isAlongZ ? (i - 1) * 0.35 : 0, 0, isAlongZ ? 0 : (i - 1) * 0.35);
    root.add(crack);
  }

  applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.02 });
  return root;
}

/**
 * Constrói o mundo 3D completo do Andar 1 de Aethelgard:
 * - Zona Segura: Vila de Valbanna (praça ensolarada, Fonte de Cura, 3 NPCs + Quadro de Rumores)
 * - Catacumbas de Valbanna (4 Zonas amplas, 2 Atalhos, 2 Paredes Rachadas com Salas Secretas, Armadilhas, Diários)
 * - Câmara do Chefe Varkul (arena octogonal/circular rúnica com 4 pilares destrutíveis e Portal de Ascensão)
 */
export function buildFloor1World3D(scene: THREE.Scene, loader: AssetLoader3D): BuiltWorld3D {
  const obstacles: WorldObstacleBox[] = [];
  const interactables: WorldInteractable3D[] = [];
  const crackedWalls: CrackedWall3D[] = [];
  const bossPillars: BossPillar3D[] = [];
  const traps: SpikeTrap3D[] = [];
  const enemySpawns: EnemySpawn3D[] = [];

  const flickerTorches: FlickerTorchRef[] = [];
  const flickerLights: FlickerLightRef[] = [];
  const portalVortices: PortalVortexRef[] = [];
  const groundHalos: THREE.Mesh[] = [];
  const floatingCrystals: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }> = [];

  // ---------------------------------------------------------------------------
  // Iluminação Global + Céu e Névoa Dinâmicos
  // ---------------------------------------------------------------------------
  const bgColor = new THREE.Color(0x6ec6ff);
  const fogColor = new THREE.Color(0xa5dcff);
  scene.background = bgColor;
  const sceneFog = new THREE.Fog(fogColor.getHex(), 38, 145);
  scene.fog = sceneFog;

  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.95);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
  dirLight.position.set(26, 46, 22);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 5;
  dirLight.shadow.camera.far = 180;
  dirLight.shadow.camera.left = -65;
  dirLight.shadow.camera.right = 65;
  dirLight.shadow.camera.top = 65;
  dirLight.shadow.camera.bottom = -65;
  dirLight.shadow.bias = -0.0008;
  scene.add(dirLight);

  // Materiais compartilhados de parede/piso com textura de pedra anime cel-shaded
  const valbannaWallTex = createStoneTileTexture('valbanna');
  valbannaWallTex.repeat.set(3, 1.2);
  const catacombWallTex = createStoneTileTexture('catacombs');
  catacombWallTex.repeat.set(3, 2);
  const bossWallTex = createStoneTileTexture('boss');
  bossWallTex.repeat.set(2, 2);
  const sharedGradient = createAnimeToonMaterial({ color: 0xffffff }).gradientMap;

  const valbannaWallMat = new THREE.MeshToonMaterial({ color: 0xdbe4ef, map: valbannaWallTex, gradientMap: sharedGradient });
  const valbannaCapMat = createAnimeToonMaterial({ color: 0xe2e8f0 });
  const catacombWallMat = new THREE.MeshToonMaterial({ color: 0x7b90b2, map: catacombWallTex, gradientMap: sharedGradient });
  const catacombTrimMat = createAnimeToonMaterial({ color: 0x64748b });
  const bossWallMat = new THREE.MeshToonMaterial({ color: 0x6783b5, map: bossWallTex, gradientMap: sharedGradient });

  const addFloorPlane = (
    cx: number,
    cz: number,
    width: number,
    depth: number,
    variant: 'valbanna' | 'catacombs' | 'boss',
    tileScale = 4
  ): THREE.Mesh => {
    const tex = createStoneTileTexture(variant);
    tex.repeat.set(Math.max(1, width / tileScale), Math.max(1, depth / tileScale));
    const mat = new THREE.MeshToonMaterial({
      map: tex,
      gradientMap: createAnimeToonMaterial({ color: 0xffffff }).gradientMap,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  const addWallBox = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    height: number,
    style: 'valbanna' | 'catacombs' | 'boss',
    id?: string
  ): WorldObstacleBox => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;

    const wallMat =
      style === 'valbanna' ? valbannaWallMat : style === 'boss' ? bossWallMat : catacombWallMat;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), wallMat);
    wall.position.set(cx, height / 2, cz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);

    // Cornija superior para leitura arquitetônica cel-shaded
    const capMat = style === 'valbanna' ? valbannaCapMat : catacombTrimMat;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.28, d + 0.16), capMat);
    cap.position.set(cx, height + 0.1, cz);
    scene.add(cap);

    const box: WorldObstacleBox = {
      id,
      minX,
      maxX,
      minZ,
      maxZ,
      maxY: height,
      active: true,
    };
    obstacles.push(box);
    return box;
  };

  const addWallTorch = (x: number, y: number, z: number, rotY: number, cobalt = false): void => {
    const { group, flame } = createWallTorchMesh(cobalt);
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    scene.add(group);
    flickerTorches.push({
      flame,
      baseScaleY: 1,
      phase: x * 0.7 + z * 0.3,
    });
  };

  const addPointLight = (
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    distance: number,
    flickerAmp = 0
  ): THREE.PointLight => {
    const light = new THREE.PointLight(color, intensity, distance, 1.5);
    light.position.set(x, y, z);
    scene.add(light);
    if (flickerAmp > 0) {
      flickerLights.push({
        light,
        baseIntensity: intensity,
        amplitude: flickerAmp,
        speed: 6.5 + (Math.abs(x + z) % 3),
        phase: x * 0.4 + z * 0.2,
      });
    }
    return light;
  };

  // ===========================================================================
  // 1. ZONA SEGURA — VILA DE VALBANNA (x: -22..+22, z: -18..+18)
  // ===========================================================================
  // Gramado anime esmeralda ao redor da vila
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(130, 82),
    createAnimeToonMaterial({ color: 0x22c55e })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(0, -0.05, 8);
  grass.receiveShadow = true;
  scene.add(grass);

  // Piso de paralelepípedos ensolarados da praça
  addFloorPlane(0, 0, 44, 36, 'valbanna', 3.5);

  // Muros baixos da Vila (y = 3.2m)
  const townWallH = 3.2;
  // Sul
  addWallBox(-23.6, 23.6, 18, 19.6, townWallH, 'valbanna');
  // Oeste
  addWallBox(-23.6, -22, -18, 18, townWallH, 'valbanna');
  // Leste (abertura z: -16..-10 para o Atalho 2)
  addWallBox(22, 23.6, -10, 18, townWallH, 'valbanna');
  addWallBox(22, 23.6, -18, -16, townWallH, 'valbanna');
  // Norte (abertura principal x: -5..+5 para Catacumbas, e abertura oeste x: -18..-12.6 para Atalho 1)
  addWallBox(-23.6, -18, -19.6, -18, townWallH, 'valbanna');
  addWallBox(-12.6, -5, -19.6, -18, townWallH, 'valbanna');
  addWallBox(5, 23.6, -19.6, -18, townWallH, 'valbanna');

  // Grande Arco de Pedra ao Norte (z = -18, abertura 10m em x: -5..+5)
  const archPillarL = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 6.4, 2.2),
    createAnimeToonMaterial({ color: 0x64748b })
  );
  archPillarL.position.set(-5.6, 3.2, -18.8);
  archPillarL.castShadow = true;
  const archPillarR = archPillarL.clone();
  archPillarR.position.x = 5.6;
  const archLintel = new THREE.Mesh(
    new THREE.BoxGeometry(13.6, 1.5, 2.4),
    createAnimeToonMaterial({ color: 0x475569 })
  );
  archLintel.position.set(0, 6.4, -18.8);
  archLintel.castShadow = true;
  const archCrest = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.65, 0),
    createAnimeToonMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.6 })
  );
  archCrest.position.set(0, 7.45, -18.2);
  scene.add(archPillarL, archPillarR, archLintel, archCrest);

  // Árvores anime estilizadas fora dos muros de Valbanna
  const treeCoords: Array<[number, number, number]> = [
    [-28, 12, 1.15],
    [-31, 0, 1.0],
    [-27, -12, 1.2],
    [29, 14, 1.1],
    [32, 3, 1.25],
    [-16, 25, 1.1],
    [0, 27, 1.3],
    [16, 25, 1.05],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    const tree = createAnimeTree(sc);
    tree.position.set(tx, 0, tz);
    scene.add(tree);
  }

  // Fonte de Valbanna 3D em (0, 0, 2) + zona de cura (raio 5.5m)
  const fountainPos = new THREE.Vector3(0, 0, 2);
  const fountainHealRadius = 5.5;
  const fountainMesh = instantiatePropOrFallback(
    loader,
    'prop-valbanna-fountain-3d',
    createProceduralFountain
  );
  fountainMesh.position.copy(fountainPos);
  scene.add(fountainMesh);

  // Obstáculo central da fonte (permite andar em volta sem atravessar a bacia)
  obstacles.push({
    id: 'valbanna-fountain',
    minX: -2.6,
    maxX: 2.6,
    minZ: -0.6,
    maxZ: 4.6,
    maxY: 2.8,
    active: true,
  });

  // Halo suave da zona de cura da Fonte
  const fountainHealRing = createGroundHalo(fountainHealRadius, 0x22d3ee);
  fountainHealRing.position.set(fountainPos.x, 0.03, fountainPos.z);
  scene.add(fountainHealRing);
  groundHalos.push(fountainHealRing);

  const fountainCrystal = fountainMesh.getObjectByName('FountainCrystal');
  const fountainCrystalRing = fountainMesh.getObjectByName('FountainCrystalRing');
  addPointLight(0, 3.4, 2, 0x22d3ee, 2.2, 16, 0.35);

  // --- NPC 1: Garrick (Ferreiro) em (-9, 0, -2) + Bigorna e Braseiro ---
  const garrickPos = new THREE.Vector3(-9, 0, -2);
  const garrickMesh = loader.hasModel('npc-blacksmith-3d')
    ? loader.instantiate('npc-blacksmith-3d')
    : createStylizedNpcMesh({
        id: 'npc-blacksmith',
        cloakColor: 0x7c2d12,
        tunicColor: 0x451a03,
        accentColor: 0xf97316,
        hairColor: 0x334155,
      });
  garrickMesh.position.copy(garrickPos);
  garrickMesh.rotation.y = Math.PI * 0.35;
  scene.add(garrickMesh);

  const garrickLabel = createBillboardLabel('Garrick', 'Ferreiro [E] Forja', '#fb923c');
  garrickLabel.position.set(garrickPos.x, 2.85, garrickPos.z);
  scene.add(garrickLabel);

  const garrickHalo = createGroundHalo(1.35, 0xf97316);
  garrickHalo.position.set(garrickPos.x, 0.04, garrickPos.z);
  scene.add(garrickHalo);
  groundHalos.push(garrickHalo);

  // Bigorna + Braseiro emissivo perto de Garrick
  const anvil = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.72, 0.58),
    createAnimeToonMaterial({ color: 0x334155 })
  );
  anvil.position.set(-11.2, 0.36, -1.2);
  anvil.castShadow = true;
  scene.add(anvil);

  const brazierBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.48, 0.9, 8),
    createAnimeToonMaterial({ color: 0x1e293b })
  );
  brazierBase.position.set(-11.4, 0.45, -3.1);
  brazierBase.castShadow = true;
  scene.add(brazierBase);

  const brazierCoals = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.45, 0),
    createAnimeToonMaterial({ color: 0xfb923c, emissive: 0xea580c, emissiveIntensity: 2.1 })
  );
  brazierCoals.position.set(-11.4, 1.05, -3.1);
  scene.add(brazierCoals);
  flickerTorches.push({ flame: brazierCoals, baseScaleY: 1, phase: 1.1 });
  addPointLight(-11.4, 2.1, -3.1, 0xf97316, 2.1, 13, 0.45);

  interactables.push({
    id: 'npc-blacksmith',
    kind: 'npc',
    label: 'Garrick — Forja de Ferroluz [E]',
    position: garrickPos.clone(),
    radius: 3.2,
    mesh: garrickMesh,
    used: false,
    loreId: 'npc-blacksmith',
    npcAction: 'forge',
  });

  // --- NPC 2: Sera (Mercadora de Cristais) em (9, 0, -2) + Cristais Flutuantes ---
  const seraPos = new THREE.Vector3(9, 0, -2);
  const seraMesh = loader.hasModel('npc-crystal-merchant-3d')
    ? loader.instantiate('npc-crystal-merchant-3d')
    : createStylizedNpcMesh({
        id: 'npc-crystal-merchant',
        cloakColor: 0x0e7490,
        tunicColor: 0x1e3a5f,
        accentColor: 0x38bdf8,
        hairColor: 0xe0f2fe,
      });
  seraMesh.position.copy(seraPos);
  seraMesh.rotation.y = -Math.PI * 0.35;
  scene.add(seraMesh);

  const seraLabel = createBillboardLabel('Sera', 'Cristais [E] Loja', '#38bdf8');
  seraLabel.position.set(seraPos.x, 2.85, seraPos.z);
  scene.add(seraLabel);

  const seraHalo = createGroundHalo(1.35, 0x38bdf8);
  seraHalo.position.set(seraPos.x, 0.04, seraPos.z);
  scene.add(seraHalo);
  groundHalos.push(seraHalo);

  // Cristais flutuantes da barraca de Sera
  const shopCrystalOffsets: Array<[number, number, number, number]> = [
    [11.2, 1.35, -1.2, 0x22d3ee],
    [11.6, 1.75, -2.5, 0x4ade80],
    [11.0, 1.45, -3.6, 0x60a5fa],
  ];
  for (let i = 0; i < shopCrystalOffsets.length; i++) {
    const entry = shopCrystalOffsets[i];
    if (!entry) continue;
    const [cx, cy, cz, col] = entry;
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      createAnimeToonMaterial({ color: col, emissive: col, emissiveIntensity: 1.65 })
    );
    crystal.position.set(cx, cy, cz);
    scene.add(crystal);
    floatingCrystals.push({ mesh: crystal, baseY: cy, phase: i * 1.9 });
  }

  interactables.push({
    id: 'npc-crystal-merchant',
    kind: 'npc',
    label: 'Sera — Loja de Cristais [E]',
    position: seraPos.clone(),
    radius: 3.2,
    mesh: seraMesh,
    used: false,
    loreId: 'npc-crystal-merchant',
    npcAction: 'shop',
  });

  // --- NPC 3: Kaelen (Batedor da Vanguard) em (-4, 0, -11) ---
  const kaelenPos = new THREE.Vector3(-4, 0, -11);
  const kaelenMesh = loader.hasModel('npc-vanguard-scout-3d')
    ? loader.instantiate('npc-vanguard-scout-3d')
    : createStylizedNpcMesh({
        id: 'npc-vanguard-scout',
        cloakColor: 0x1e293b,
        tunicColor: 0x334155,
        accentColor: 0x34d399,
        hairColor: 0x0f172a,
      });
  kaelenMesh.position.copy(kaelenPos);
  kaelenMesh.rotation.y = Math.PI * 0.15;
  scene.add(kaelenMesh);

  const kaelenLabel = createBillboardLabel('Kaelen', 'Batedor da Vanguard [E]', '#34d399');
  kaelenLabel.position.set(kaelenPos.x, 2.85, kaelenPos.z);
  scene.add(kaelenLabel);

  const kaelenHalo = createGroundHalo(1.3, 0x34d399);
  kaelenHalo.position.set(kaelenPos.x, 0.04, kaelenPos.z);
  scene.add(kaelenHalo);
  groundHalos.push(kaelenHalo);

  interactables.push({
    id: 'npc-vanguard-scout',
    kind: 'npc',
    label: 'Kaelen — Batedor da Vanguard [E]',
    position: kaelenPos.clone(),
    radius: 3.2,
    mesh: kaelenMesh,
    used: false,
    loreId: 'npc-vanguard-scout',
    npcAction: 'lore',
  });

  // --- Quadro de Rumores em (4, 0, -11) ---
  const boardPos = new THREE.Vector3(4, 0, -11);
  const boardMesh = createRumorBoardMesh();
  boardMesh.position.copy(boardPos);
  scene.add(boardMesh);

  const boardLabel = createBillboardLabel('Quadro de Rumores', 'Pistas do Andar 1 [E]', '#fbbf24');
  boardLabel.position.set(boardPos.x, 3.55, boardPos.z);
  scene.add(boardLabel);

  const boardHalo = createGroundHalo(1.4, 0xfbbf24);
  boardHalo.position.set(boardPos.x, 0.04, boardPos.z);
  scene.add(boardHalo);
  groundHalos.push(boardHalo);

  interactables.push({
    id: 'prop-rumor-board',
    kind: 'rumor_board',
    label: 'Ler Quadro de Rumores [E]',
    position: boardPos.clone(),
    radius: 3.2,
    mesh: boardMesh,
    used: false,
    loreId: 'prop-rumor-board',
  });

  // ===========================================================================
  // 2. CATACUMBAS DE VALBANNA (z: -18..-118, paredes y = 6.5m)
  // ===========================================================================
  const catWallH = 6.5;

  // --- ZONA 1: Corredor da Muralha (z: -18..-44, x: -6..+6, 12m largura) ---
  addFloorPlane(0, -31, 12, 26, 'catacombs', 4);
  addWallBox(-7.6, -6, -44, -18, catWallH, 'catacombs');
  addWallBox(6, 7.6, -44, -18, catWallH, 'catacombs');

  // Tochas visuais + PointLight estratégica da Zona 1
  addWallTorch(-5.85, 3.6, -24, Math.PI / 2);
  addWallTorch(5.85, 3.6, -24, -Math.PI / 2);
  addWallTorch(-5.85, 3.6, -38, Math.PI / 2);
  addWallTorch(5.85, 3.6, -38, -Math.PI / 2);
  addPointLight(0, 4.4, -29, 0xfb923c, 2.8, 22, 0.45);
  addPointLight(0, 4.4, -42, 0xfb923c, 2.6, 22, 0.4);

  // Armadilha de espinhos 1 (Zona 1)
  const trap1 = createSpikeTrap3D('trap-zone1-a', 0, -32.5, 2.2, 0);
  scene.add(trap1.mesh);
  traps.push(trap1);

  // Diário 1
  const diary1Pos = new THREE.Vector3(-4.2, 0, -23);
  const diary1Mesh = createDiaryPedestalMesh();
  diary1Mesh.position.copy(diary1Pos);
  scene.add(diary1Mesh);
  const d1Halo = createGroundHalo(1.0, 0xfbbf24);
  d1Halo.position.set(diary1Pos.x, 0.04, diary1Pos.z);
  scene.add(d1Halo);
  groundHalos.push(d1Halo);
  interactables.push({
    id: 'lore-diary-01',
    kind: 'diary',
    label: 'Ler Diário #1 [E]',
    position: diary1Pos,
    radius: 2.6,
    mesh: diary1Mesh,
    used: false,
    loreId: 'lore-diary-01',
  });

  // Inimigos Zona 1: 2x kobold-scout
  enemySpawns.push(
    {
      id: 'spawn-z1-scout-1',
      enemyId: 'kobold-scout',
      zoneId: 'zone-outer-wall',
      position: new THREE.Vector3(-2.4, 0, -28),
      patrolRadius: 3.5,
    },
    {
      id: 'spawn-z1-scout-2',
      enemyId: 'kobold-scout',
      zoneId: 'zone-outer-wall',
      position: new THREE.Vector3(2.4, 0, -37),
      patrolRadius: 3.5,
    }
  );

  // --- ZONA 2: Galeria das Emboscadas (z: -44..-72, x: -11..+11, 22m largura) ---
  addFloorPlane(0, -58, 22, 28, 'catacombs', 4);
  // Ombros sul (z = -44)
  addWallBox(-12.6, -6, -45.6, -44, catWallH, 'catacombs');
  addWallBox(6, 12.6, -45.6, -44, catWallH, 'catacombs');
  // Ombros norte (z = -72, abertura 12m em x: -6..+6)
  addWallBox(-12.6, -6, -72, -70.4, catWallH, 'catacombs');
  addWallBox(6, 12.6, -72, -70.4, catWallH, 'catacombs');
  // Parede Oeste (com vão z: -59..-53 para Portão de Atalho 1)
  addWallBox(-12.6, -11, -53, -44, catWallH, 'catacombs');
  addWallBox(-12.6, -11, -72, -59, catWallH, 'catacombs');
  // Parede Leste (com vão z: -61..-55 para Parede Rachada 1)
  addWallBox(11, 12.6, -55, -44, catWallH, 'catacombs');
  addWallBox(11, 12.6, -72, -61, catWallH, 'catacombs');

  // 2 Pilares Centrais 3D na Galeria
  for (const px of [-4.8, 4.8]) {
    const pMesh = instantiatePropOrFallback(loader, 'prop-dungeon-pillar-3d', () =>
      createProceduralPillar('catacombs')
    );
    pMesh.position.set(px, 0, -58);
    scene.add(pMesh);
    obstacles.push({
      minX: px - 1.05,
      maxX: px + 1.05,
      minZ: -58 - 1.05,
      maxZ: -58 + 1.05,
      maxY: 6.4,
      active: true,
    });
  }

  // Corredor do Atalho 1 (Oeste: x: -18..-12.6, z: -59..-18 ligando direto a Valbanna)
  addFloorPlane(-15.3, -38.5, 5.6, 42, 'catacombs', 4);
  addWallBox(-19.6, -18, -60.6, -18, catWallH, 'catacombs');
  addWallBox(-19.6, -11, -60.6, -59, catWallH, 'catacombs');
  addWallBox(-12.6, -11, -44, -18, catWallH, 'catacombs');

  // Portão de Ferro do Atalho 1 (x: -12.4..-11.2, z: -59..-53)
  const gate1ObstacleId = 'gate-shortcut-1';
  obstacles.push({
    id: gate1ObstacleId,
    minX: -12.4,
    maxX: -11.0,
    minZ: -59,
    maxZ: -53,
    maxY: 5.2,
    active: true,
  });
  const gate1Mesh = createIronGateMesh(0.4, 5.2, 6.0);
  gate1Mesh.position.set(-11.7, 0, -56);
  scene.add(gate1Mesh);

  // Alavanca de Atalho 1
  const lever1Pos = new THREE.Vector3(-9.2, 0, -52);
  const lever1Mesh = createLeverMesh();
  lever1Mesh.position.copy(lever1Pos);
  scene.add(lever1Mesh);
  const l1Halo = createGroundHalo(1.15, 0xf59e0b);
  l1Halo.position.set(lever1Pos.x, 0.04, lever1Pos.z);
  scene.add(l1Halo);
  groundHalos.push(l1Halo);
  interactables.push({
    id: 'lever-shortcut-1',
    kind: 'lever',
    label: 'Puxar Alavanca — Atalho p/ Valbanna [E]',
    position: lever1Pos,
    radius: 2.8,
    mesh: lever1Mesh,
    used: false,
    gateObstacleId: gate1ObstacleId,
    gateMesh: gate1Mesh,
  });

  // Parede Rachada 1 + Sala Secreta 1 + Baú 3D (+1 Skill Point + 200 Col)
  addFloorPlane(16.3, -58, 7.6, 10, 'catacombs', 4);
  addWallBox(12.6, 21.6, -64.6, -63, catWallH, 'catacombs');
  addWallBox(12.6, 21.6, -53, -51.4, catWallH, 'catacombs');
  addWallBox(20, 21.6, -64.6, -51.4, catWallH, 'catacombs');

  const cw1Obstacle: WorldObstacleBox = {
    id: 'cracked-wall-1',
    minX: 11,
    maxX: 12.6,
    minZ: -61,
    maxZ: -55,
    maxY: catWallH,
    active: true,
  };
  obstacles.push(cw1Obstacle);
  const cw1Mesh = createCrackedWallMesh(1.6, catWallH, 6.0);
  cw1Mesh.position.set(11.8, 0, -58);
  scene.add(cw1Mesh);
  crackedWalls.push({
    id: 'cracked-wall-1',
    obstacle: cw1Obstacle,
    mesh: cw1Mesh,
    hp: 60,
    maxHp: 60,
    broken: false,
    position: new THREE.Vector3(11.8, 0, -58),
  });

  const chest1Pos = new THREE.Vector3(17.5, 0, -58);
  const chest1Mesh = createTreasureChestMesh();
  chest1Mesh.position.copy(chest1Pos);
  chest1Mesh.rotation.y = -Math.PI / 2;
  scene.add(chest1Mesh);
  const c1Halo = createGroundHalo(1.2, 0x38bdf8);
  c1Halo.position.set(chest1Pos.x, 0.04, chest1Pos.z);
  scene.add(c1Halo);
  groundHalos.push(c1Halo);
  interactables.push({
    id: 'chest-secret-1',
    kind: 'chest',
    label: 'Abrir Baú Secreto (+1 SP, +200 Col) [E]',
    position: chest1Pos,
    radius: 2.8,
    mesh: chest1Mesh,
    used: false,
    rewardSkillPoints: 1,
    rewardCol: 200,
  });

  // 2 Armadilhas de Espinhos 3D na Zona 2
  const trap2 = createSpikeTrap3D('trap-zone2-a', -4.5, -50, 2.2, 1.4);
  const trap3 = createSpikeTrap3D('trap-zone2-b', 4.5, -66, 2.2, 2.8);
  scene.add(trap2.mesh, trap3.mesh);
  traps.push(trap2, trap3);

  // Diário 2
  const diary2Pos = new THREE.Vector3(8.5, 0, -48);
  const diary2Mesh = createDiaryPedestalMesh();
  diary2Mesh.position.copy(diary2Pos);
  scene.add(diary2Mesh);
  const d2Halo = createGroundHalo(1.0, 0xfbbf24);
  d2Halo.position.set(diary2Pos.x, 0.04, diary2Pos.z);
  scene.add(d2Halo);
  groundHalos.push(d2Halo);
  interactables.push({
    id: 'lore-diary-02',
    kind: 'diary',
    label: 'Ler Diário #2 [E]',
    position: diary2Pos,
    radius: 2.6,
    mesh: diary2Mesh,
    used: false,
    loreId: 'lore-diary-02',
  });

  // Tochas & Luzes da Zona 2
  addWallTorch(-10.85, 3.6, -49, Math.PI / 2);
  addWallTorch(10.85, 3.6, -49, -Math.PI / 2);
  addWallTorch(-10.85, 3.6, -66, Math.PI / 2);
  addWallTorch(10.85, 3.6, -66, -Math.PI / 2);
  addPointLight(-7.5, 4.5, -56, 0xfb923c, 2.8, 25, 0.45);
  addPointLight(7.5, 4.5, -62, 0xfb923c, 2.8, 25, 0.45);

  // Inimigos Zona 2: kobold-sentinel + ruin-stalker
  enemySpawns.push(
    {
      id: 'spawn-z2-sentinel',
      enemyId: 'kobold-sentinel',
      zoneId: 'zone-ambush-gallery',
      position: new THREE.Vector3(0, 0, -55),
      patrolRadius: 4.0,
    },
    {
      id: 'spawn-z2-stalker',
      enemyId: 'ruin-stalker',
      zoneId: 'zone-ambush-gallery',
      position: new THREE.Vector3(5.5, 0, -64),
      patrolRadius: 4.5,
    }
  );

  // --- ZONA 3: Cripta das Lâminas (z: -72..-98, x: -12..+12, 24m largura) ---
  addFloorPlane(0, -85, 24, 26, 'catacombs', 4);
  // Parede Leste
  addWallBox(12, 13.6, -98, -72, catWallH, 'catacombs');
  // Parede Oeste (com vão z: -88..-82 para Parede Rachada 2)
  addWallBox(-13.6, -12, -82, -72, catWallH, 'catacombs');
  addWallBox(-13.6, -12, -98, -88, catWallH, 'catacombs');
  // Ombros norte (z = -98, abertura 13m em x: -6.5..+6.5)
  addWallBox(-13.6, -6.5, -99.6, -98, catWallH, 'catacombs');
  addWallBox(6.5, 13.6, -99.6, -98, catWallH, 'catacombs');

  // 4 Pilares decorativos nas laterais da Cripta
  const cryptPillars: Array<[number, number]> = [
    [-8.2, -78],
    [8.2, -78],
    [-8.2, -92],
    [8.2, -92],
  ];
  for (const [px, pz] of cryptPillars) {
    const pMesh = instantiatePropOrFallback(loader, 'prop-dungeon-pillar-3d', () =>
      createProceduralPillar('catacombs')
    );
    pMesh.position.set(px, 0, pz);
    scene.add(pMesh);
    obstacles.push({
      minX: px - 1.05,
      maxX: px + 1.05,
      minZ: pz - 1.05,
      maxZ: pz + 1.05,
      maxY: 6.4,
      active: true,
    });
  }

  // Parede Rachada 2 + Sala Secreta 2 + Baú 3D (+1 Skill Point + 300 Col + mat-cobalt-shard)
  addFloorPlane(-17.3, -85, 7.6, 10, 'catacombs', 4);
  addWallBox(-22.6, -13.6, -91.6, -90, catWallH, 'catacombs');
  addWallBox(-22.6, -13.6, -80, -78.4, catWallH, 'catacombs');
  addWallBox(-22.6, -21, -91.6, -78.4, catWallH, 'catacombs');

  const cw2Obstacle: WorldObstacleBox = {
    id: 'cracked-wall-2',
    minX: -13.6,
    maxX: -12,
    minZ: -88,
    maxZ: -82,
    maxY: catWallH,
    active: true,
  };
  obstacles.push(cw2Obstacle);
  const cw2Mesh = createCrackedWallMesh(1.6, catWallH, 6.0);
  cw2Mesh.position.set(-12.8, 0, -85);
  scene.add(cw2Mesh);
  crackedWalls.push({
    id: 'cracked-wall-2',
    obstacle: cw2Obstacle,
    mesh: cw2Mesh,
    hp: 80,
    maxHp: 80,
    broken: false,
    position: new THREE.Vector3(-12.8, 0, -85),
  });

  const chest2Pos = new THREE.Vector3(-18.5, 0, -85);
  const chest2Mesh = createTreasureChestMesh();
  chest2Mesh.position.copy(chest2Pos);
  chest2Mesh.rotation.y = Math.PI / 2;
  scene.add(chest2Mesh);
  const c2Halo = createGroundHalo(1.2, 0x38bdf8);
  c2Halo.position.set(chest2Pos.x, 0.04, chest2Pos.z);
  scene.add(c2Halo);
  groundHalos.push(c2Halo);
  interactables.push({
    id: 'chest-secret-2',
    kind: 'chest',
    label: 'Abrir Baú Secreto (+1 SP, +300 Col, Estilhaço) [E]',
    position: chest2Pos,
    radius: 2.8,
    mesh: chest2Mesh,
    used: false,
    rewardSkillPoints: 1,
    rewardCol: 300,
    rewardMaterialId: 'mat-cobalt-shard',
  });

  // Diário 3
  const diary3Pos = new THREE.Vector3(9.5, 0, -76);
  const diary3Mesh = createDiaryPedestalMesh();
  diary3Mesh.position.copy(diary3Pos);
  scene.add(diary3Mesh);
  const d3Halo = createGroundHalo(1.0, 0xfbbf24);
  d3Halo.position.set(diary3Pos.x, 0.04, diary3Pos.z);
  scene.add(d3Halo);
  groundHalos.push(d3Halo);
  interactables.push({
    id: 'lore-diary-03',
    kind: 'diary',
    label: 'Ler Diário #3 [E]',
    position: diary3Pos,
    radius: 2.6,
    mesh: diary3Mesh,
    used: false,
    loreId: 'lore-diary-03',
  });

  // Tochas & Luzes da Zona 3
  addWallTorch(-11.85, 3.6, -77, Math.PI / 2);
  addWallTorch(11.85, 3.6, -77, -Math.PI / 2);
  addWallTorch(-11.85, 3.6, -93, Math.PI / 2);
  addWallTorch(11.85, 3.6, -93, -Math.PI / 2);
  addPointLight(-7.5, 4.6, -82, 0xfb923c, 2.8, 26, 0.45);
  addPointLight(7.5, 4.6, -90, 0xfb923c, 2.8, 26, 0.45);

  // Inimigos Zona 3: Elite kobold-executioner + kobold-scout
  enemySpawns.push(
    {
      id: 'spawn-z3-executioner',
      enemyId: 'kobold-executioner',
      zoneId: 'zone-rusted-crypt',
      position: new THREE.Vector3(0, 0, -85),
      patrolRadius: 4.5,
    },
    {
      id: 'spawn-z3-scout',
      enemyId: 'kobold-scout',
      zoneId: 'zone-rusted-crypt',
      position: new THREE.Vector3(6.2, 0, -81),
      patrolRadius: 4.0,
    }
  );

  // --- ZONA 4: Antecâmara do Trono (z: -98..-118, x: -6.5..+6.5, 13m largura) ---
  addFloorPlane(0, -108, 13, 20, 'catacombs', 4);
  addWallBox(-8.1, -6.5, -118, -98, catWallH, 'catacombs');
  addWallBox(-8.1, 8.1, -119.6, -118, catWallH, 'catacombs');
  // Parede Leste com vão z: -108..-102 para Portão de Atalho 2
  addWallBox(6.5, 8.1, -102, -98, catWallH, 'catacombs');
  addWallBox(6.5, 8.1, -118, -108, catWallH, 'catacombs');

  // Corredor do Atalho 2 (Leste: liga Zona 4 de volta à lateral Leste de Valbanna em z: -16..-10)
  addFloorPlane(17.8, -105, 19.6, 6, 'catacombs', 4);
  addFloorPlane(24.8, -56, 5.6, 92, 'catacombs', 4);
  addWallBox(8.1, 29.1, -109.6, -108, catWallH, 'catacombs');
  addWallBox(8.1, 22, -102, -100.4, catWallH, 'catacombs');
  addWallBox(27.6, 29.2, -109.6, -8.4, catWallH, 'catacombs');
  addWallBox(22, 29.2, -10, -8.4, catWallH, 'catacombs');
  addWallBox(20.4, 22, -102, -16, catWallH, 'catacombs');

  // Portão de Ferro do Atalho 2 (x: +6.5..+8.1, z: -108..-102)
  const gate2ObstacleId = 'gate-shortcut-2';
  obstacles.push({
    id: gate2ObstacleId,
    minX: 6.5,
    maxX: 8.1,
    minZ: -108,
    maxZ: -102,
    maxY: 5.2,
    active: true,
  });
  const gate2Mesh = createIronGateMesh(0.4, 5.2, 6.0);
  gate2Mesh.position.set(7.3, 0, -105);
  scene.add(gate2Mesh);

  // Alavanca de Atalho 2
  const lever2Pos = new THREE.Vector3(5.0, 0, -101);
  const lever2Mesh = createLeverMesh();
  lever2Mesh.position.copy(lever2Pos);
  scene.add(lever2Mesh);
  const l2Halo = createGroundHalo(1.15, 0x38bdf8);
  l2Halo.position.set(lever2Pos.x, 0.04, lever2Pos.z);
  scene.add(l2Halo);
  groundHalos.push(l2Halo);
  interactables.push({
    id: 'lever-shortcut-2',
    kind: 'lever',
    label: 'Puxar Alavanca — Atalho da Antecâmara [E]',
    position: lever2Pos,
    radius: 2.8,
    mesh: lever2Mesh,
    used: false,
    gateObstacleId: gate2ObstacleId,
    gateMesh: gate2Mesh,
  });

  // Diário 4
  const diary4Pos = new THREE.Vector3(-4.8, 0, -104);
  const diary4Mesh = createDiaryPedestalMesh();
  diary4Mesh.position.copy(diary4Pos);
  scene.add(diary4Mesh);
  const d4Halo = createGroundHalo(1.0, 0x38bdf8);
  d4Halo.position.set(diary4Pos.x, 0.04, diary4Pos.z);
  scene.add(d4Halo);
  groundHalos.push(d4Halo);
  interactables.push({
    id: 'lore-diary-04',
    kind: 'diary',
    label: 'Ler Diário #4 [E]',
    position: diary4Pos,
    radius: 2.6,
    mesh: diary4Mesh,
    used: false,
    loreId: 'lore-diary-04',
  });

  // Tochas cerimoniais azuis/âmbar da Antecâmara
  addWallTorch(-6.35, 3.6, -103, Math.PI / 2, false);
  addWallTorch(6.35, 3.6, -100.5, -Math.PI / 2, false);
  addWallTorch(-6.35, 3.6, -112, Math.PI / 2, true);
  addWallTorch(6.35, 3.6, -112, -Math.PI / 2, true);
  addPointLight(-4.5, 4.4, -106, 0xfb923c, 2.4, 22, 0.35);
  addPointLight(0, 4.8, -114, 0x38bdf8, 3.2, 24, 0.45);

  // Monumental Portão Duplo de Cobalto 3D em (0, 0, -115)
  const bossGatePos = new THREE.Vector3(0, 0, -115);
  let bossGateMesh: THREE.Group;
  const loadedBossGate = loader.instantiate('prop-boss-portal-3d');
  if (loadedBossGate.getObjectByName('Torso')) {
    const built = createProceduralPortal('boss_gate');
    bossGateMesh = built.root;
    portalVortices.push(built.vortex);
  } else {
    bossGateMesh = loadedBossGate;
  }
  bossGateMesh.position.copy(bossGatePos);
  scene.add(bossGateMesh);

  const bossGateLabel = createBillboardLabel('Câmara de Varkul', 'Chefe do Andar 1 [E]', '#38bdf8');
  bossGateLabel.position.set(bossGatePos.x, 5.2, bossGatePos.z + 1.2);
  scene.add(bossGateLabel);

  const bossGateHalo = createGroundHalo(2.3, 0x38bdf8);
  bossGateHalo.position.set(bossGatePos.x, 0.05, bossGatePos.z + 1.4);
  scene.add(bossGateHalo);
  groundHalos.push(bossGateHalo);

  interactables.push({
    id: 'prop-boss-gate',
    kind: 'boss_gate',
    label: 'Cruzar Portão de Cobalto — Enfrentar Varkul [E]',
    position: new THREE.Vector3(0, 0, -113.5),
    radius: 3.6,
    mesh: bossGateMesh,
    used: false,
  });

  // ===========================================================================
  // 3. CÂMARA DO CHEFE VARKUL 3D (x: +90, z: -60, raio 22m)
  // ===========================================================================
  const bossCenterX = 90;
  const bossCenterZ = -60;
  const bossRadius = 22;

  // Piso octogonal/dodecagonal rúnico
  const bossFloorTex = createStoneTileTexture('boss');
  bossFloorTex.repeat.set(11, 11);
  const bossFloorMat = new THREE.MeshToonMaterial({
    map: bossFloorTex,
    gradientMap: createAnimeToonMaterial({ color: 0xffffff }).gradientMap,
  });
  const bossFloor = new THREE.Mesh(new THREE.CircleGeometry(bossRadius + 1.2, 12), bossFloorMat);
  bossFloor.rotation.x = -Math.PI / 2;
  bossFloor.position.set(bossCenterX, 0, bossCenterZ);
  bossFloor.receiveShadow = true;
  scene.add(bossFloor);

  // Círculo rúnico cobalto central no piso da arena
  const bossRuneRing = new THREE.Mesh(
    new THREE.RingGeometry(7.2, 7.65, 48),
    createAnimeToonMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  bossRuneRing.rotation.x = -Math.PI / 2;
  bossRuneRing.position.set(bossCenterX, 0.03, bossCenterZ);
  scene.add(bossRuneRing);

  // Muralha circular de pedra (12 segmentos de parede com CameraObstacleBox)
  const segments = 12;
  const wallH = 8.2;
  const segLen = 2 * bossRadius * Math.tan(Math.PI / segments) + 0.9;
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const wx = bossCenterX + Math.sin(angle) * (bossRadius + 0.6);
    const wz = bossCenterZ + Math.cos(angle) * (bossRadius + 0.6);

    const segMesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, wallH, 1.8), bossWallMat);
    segMesh.position.set(wx, wallH / 2, wz);
    segMesh.rotation.y = angle;
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    scene.add(segMesh);

    const segCap = new THREE.Mesh(
      new THREE.BoxGeometry(segLen + 0.2, 0.35, 2.0),
      createAnimeToonMaterial({ color: 0x1e3a5f })
    );
    segCap.position.set(wx, wallH + 0.15, wz);
    segCap.rotation.y = angle;
    scene.add(segCap);

    // Tocha cobalto a cada 2 segmentos
    if (i % 2 === 0) {
      const tx = bossCenterX + Math.sin(angle) * (bossRadius - 0.5);
      const tz = bossCenterZ + Math.cos(angle) * (bossRadius - 0.5);
      addWallTorch(tx, 4.4, tz, angle + Math.PI, true);
    }

    // AABB aproximado do segmento para câmera e colisão
    const halfSpanX = Math.abs(Math.cos(angle)) * (segLen * 0.5) + Math.abs(Math.sin(angle)) * 0.9;
    const halfSpanZ = Math.abs(Math.sin(angle)) * (segLen * 0.5) + Math.abs(Math.cos(angle)) * 0.9;
    obstacles.push({
      id: `boss-wall-${i}`,
      minX: wx - halfSpanX,
      maxX: wx + halfSpanX,
      minZ: wz - halfSpanZ,
      maxZ: wz + halfSpanZ,
      maxY: wallH,
      active: true,
    });
  }

  // 4 Pilares 3D Destrutíveis em torno do centro da Arena
  const bossPillarOffsets: Array<[number, number]> = [
    [-8.5, -8.5],
    [8.5, -8.5],
    [-8.5, 8.5],
    [8.5, 8.5],
  ];
  for (let i = 0; i < bossPillarOffsets.length; i++) {
    const offset = bossPillarOffsets[i];
    if (!offset) continue;
    const px = bossCenterX + offset[0];
    const pz = bossCenterZ + offset[1];
    const pMesh = instantiatePropOrFallback(loader, 'prop-dungeon-pillar-3d', () =>
      createProceduralPillar('boss')
    );
    pMesh.position.set(px, 0, pz);
    scene.add(pMesh);

    const pObstacle: WorldObstacleBox = {
      id: `boss-pillar-${i + 1}`,
      minX: px - 1.1,
      maxX: px + 1.1,
      minZ: pz - 1.1,
      maxZ: pz + 1.1,
      maxY: 6.4,
      active: true,
    };
    obstacles.push(pObstacle);
    bossPillars.push({
      id: `boss-pillar-${i + 1}`,
      obstacle: pObstacle,
      mesh: pMesh,
      hp: 100,
      maxHp: 100,
      broken: false,
      position: new THREE.Vector3(px, 0, pz),
    });
  }

  // Iluminação dramática cobalto na Câmara do Chefe
  addPointLight(bossCenterX, 8.0, bossCenterZ, 0x38bdf8, 3.8, 42, 0.35);
  addPointLight(bossCenterX, 4.5, -78, 0x22d3ee, 3.0, 24, 0.4);

  // Portal de Ascensão 3D ao fundo (90, 0, -79)
  const ascensionPos = new THREE.Vector3(bossCenterX, 0, -79);
  const ascensionBuilt = createProceduralPortal('ascension');
  ascensionBuilt.root.position.copy(ascensionPos);
  scene.add(ascensionBuilt.root);
  portalVortices.push(ascensionBuilt.vortex);

  const ascensionLabel = createBillboardLabel('Portal de Ascensão', 'Andar 2 — Aethelgard [E]', '#67e8f9');
  ascensionLabel.position.set(ascensionPos.x, 5.4, ascensionPos.z + 1.2);
  scene.add(ascensionLabel);

  const ascensionHalo = createGroundHalo(2.4, 0x67e8f9);
  ascensionHalo.position.set(ascensionPos.x, 0.05, ascensionPos.z + 1.4);
  scene.add(ascensionHalo);
  groundHalos.push(ascensionHalo);

  interactables.push({
    id: 'prop-ascension-portal',
    kind: 'ascension_portal',
    label: 'Ativar Portal de Ascensão (Andar 2) [E]',
    position: new THREE.Vector3(bossCenterX, 0, -77.2),
    radius: 3.8,
    mesh: ascensionBuilt.root,
    used: false,
  });

  // ===========================================================================
  // Posições-Chave e Loop de Atualização Ambiental (60fps)
  // ===========================================================================
  const valbannaSpawnPos = new THREE.Vector3(0, 0, 10);
  const bossSpawnPos = new THREE.Vector3(bossCenterX, 0, -68);
  const bossPlayerEntryPos = new THREE.Vector3(bossCenterX, 0, -44);

  const targetBg = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  const targetDirColor = new THREE.Color();

  const updateEnvironment = (dt: number, elapsed: number, playerPos: THREE.Vector3): void => {
    const safeDt = Math.min(dt, 0.1);
    const lerpRate = Math.min(1, safeDt * 3.5);

    // 1. Transição suave de céu, névoa e iluminação entre Valbanna, Catacumbas e Arena do Chefe
    const inBossArena = playerPos.x > 52;
    const inValbanna = !inBossArena && playerPos.z > -18;

    let targetFogNear = 15;
    let targetFogFar = 72;
    let targetHemiIntensity = 0.42;
    let targetDirIntensity = 0.45;

    if (inBossArena) {
      targetBg.setHex(0x050a18);
      targetFog.setHex(0x07122a);
      targetHemiSky.setHex(0x38bdf8);
      targetHemiGround.setHex(0x0f172a);
      targetDirColor.setHex(0x7dd3fc);
      targetFogNear = 18;
      targetFogFar = 88;
      targetHemiIntensity = 0.62;
      targetDirIntensity = 0.72;
    } else if (inValbanna) {
      targetBg.setHex(0x6ec6ff);
      targetFog.setHex(0xa5dcff);
      targetHemiSky.setHex(0xe0f2fe);
      targetHemiGround.setHex(0x3f6212);
      targetDirColor.setHex(0xfffbeb);
      targetFogNear = 38;
      targetFogFar = 148;
      targetHemiIntensity = 0.96;
      targetDirIntensity = 1.38;
    } else {
      targetBg.setHex(0x090d1a);
      targetFog.setHex(0x0c1324);
      targetHemiSky.setHex(0x334155);
      targetHemiGround.setHex(0x0b1120);
      targetDirColor.setHex(0x93c5fd);
      targetFogNear = 14;
      targetFogFar = 68;
      targetHemiIntensity = 0.42;
      targetDirIntensity = 0.42;
    }

    bgColor.lerp(targetBg, lerpRate);
    fogColor.lerp(targetFog, lerpRate);
    sceneFog.color.copy(fogColor);
    sceneFog.near = THREE.MathUtils.lerp(sceneFog.near, targetFogNear, lerpRate);
    sceneFog.far = THREE.MathUtils.lerp(sceneFog.far, targetFogFar, lerpRate);

    hemiLight.color.lerp(targetHemiSky, lerpRate);
    hemiLight.groundColor.lerp(targetHemiGround, lerpRate);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, targetHemiIntensity, lerpRate);

    dirLight.color.lerp(targetDirColor, lerpRate);
    dirLight.intensity = THREE.MathUtils.lerp(dirLight.intensity, targetDirIntensity, lerpRate);

    // 2. Tochas tremulantes (chamas + PointLights estratégicas)
    for (const torch of flickerTorches) {
      const wave = Math.sin(elapsed * 11 + torch.phase) * 0.14 + Math.cos(elapsed * 17 + torch.phase) * 0.08;
      torch.flame.scale.set(1 + wave * 0.4, torch.baseScaleY + wave, 1 + wave * 0.4);
    }

    for (const fl of flickerLights) {
      fl.light.intensity =
        fl.baseIntensity +
        Math.sin(elapsed * fl.speed + fl.phase) * fl.amplitude +
        Math.cos(elapsed * fl.speed * 1.7 + fl.phase) * (fl.amplitude * 0.4);
    }

    // 3. Cristal da Fonte de Valbanna & Cristais flutuantes de Sera
    if (fountainCrystal) {
      fountainCrystal.position.y = 3.45 + Math.sin(elapsed * 2.4) * 0.22;
      fountainCrystal.rotation.y = elapsed * 1.1;
    }
    if (fountainCrystalRing) {
      fountainCrystalRing.position.y = 3.45 + Math.sin(elapsed * 2.4) * 0.22;
      fountainCrystalRing.rotation.z = elapsed * 1.4;
      fountainCrystalRing.rotation.x = Math.PI * 0.35 + Math.sin(elapsed * 1.2) * 0.15;
    }

    for (const fc of floatingCrystals) {
      fc.mesh.position.y = fc.baseY + Math.sin(elapsed * 2.6 + fc.phase) * 0.16;
      fc.mesh.rotation.y = elapsed * 1.3 + fc.phase;
    }

    // 4. Vórtices do Portão do Chefe e Portal de Ascensão
    for (const pv of portalVortices) {
      pv.outerRing.rotation.z = elapsed * 0.9;
      pv.innerRing.rotation.z = -elapsed * 1.5;
      const pulse = 0.92 + Math.sin(elapsed * 3.2) * 0.08;
      pv.core.scale.setScalar(pulse);
    }

    // 5. Pulso suave dos halos interativos no chão
    const haloScale = 0.95 + Math.sin(elapsed * 3.0) * 0.05;
    for (const halo of groundHalos) {
      halo.scale.set(haloScale, haloScale, 1);
    }

    // 6. Ciclo das armadilhas de espinhos 3D (idle -> warn -> active)
    const cycleTotal = 4.5;
    for (const trap of traps) {
      trap.timer = (trap.timer + safeDt) % cycleTotal;
      const warnMat = trap.warnMesh.material as THREE.MeshToonMaterial;

      if (trap.timer < 2.4) {
        trap.state = 'idle';
        trap.spikesGroup.position.y = THREE.MathUtils.lerp(trap.spikesGroup.position.y, -0.62, Math.min(1, safeDt * 12));
        warnMat.opacity = THREE.MathUtils.lerp(warnMat.opacity, 0.08, Math.min(1, safeDt * 10));
        warnMat.color.setHex(0xf59e0b);
        warnMat.emissive.setHex(0xf59e0b);
      } else if (trap.timer < 3.3) {
        trap.state = 'warn';
        trap.spikesGroup.position.y = THREE.MathUtils.lerp(trap.spikesGroup.position.y, -0.32, Math.min(1, safeDt * 14));
        warnMat.opacity = 0.55 + Math.sin(elapsed * 22) * 0.25;
        warnMat.color.setHex(0xf59e0b);
        warnMat.emissive.setHex(0xf59e0b);
      } else {
        trap.state = 'active';
        trap.spikesGroup.position.y = THREE.MathUtils.lerp(trap.spikesGroup.position.y, 0.06, Math.min(1, safeDt * 24));
        warnMat.opacity = 0.82;
        warnMat.color.setHex(0xef4444);
        warnMat.emissive.setHex(0xdc2626);
      }
    }
  };

  return {
    obstacles,
    interactables,
    crackedWalls,
    bossPillars,
    traps,
    enemySpawns,
    bossSpawnPos,
    bossPlayerEntryPos,
    valbannaSpawnPos,
    fountainPos,
    fountainHealRadius,
    updateEnvironment,
  };
}
