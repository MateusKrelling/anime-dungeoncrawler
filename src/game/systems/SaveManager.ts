import type { BaseAttributes, DeathMode } from '../../types/combat';
import type { EquippedSlots, SaveSlotData } from '../../types/entities';
import { createInitialEconomyState } from './EconomySystem.ts';

export const SAVE_SLOT_IDS = ['slot-1', 'slot-2', 'slot-3'] as const;
export type SaveSlotId = (typeof SAVE_SLOT_IDS)[number];

export const SAVE_STORAGE_PREFIX = 'aethelgard_save_v1_';
export const ACTIVE_SLOT_STORAGE_KEY = 'aethelgard_active_slot_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ImportSlotResult {
  success: boolean;
  data?: SaveSlotData;
  error?: string;
}

const DEFAULT_ATTRIBUTES: BaseAttributes = {
  vit: 10,
  str: 10,
  dex: 10,
  agi: 10,
  foc: 10,
  res: 8,
};

const DEFAULT_UNLOCKED_SKILLS: readonly string[] = ['weapon-sword-1h', 'skill-slant'];
const DEFAULT_SKILL_POINTS = 6;

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function resolveDefaultStorage(): StorageLike {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Fallback para ambiente sem localStorage (ex: testes Node ou modo privado bloqueado)
  }
  return new MemoryStorage();
}

export function isSaveSlotId(value: string): value is SaveSlotId {
  return (SAVE_SLOT_IDS as readonly string[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function sanitizeNumberRecord(value: unknown): Record<string, number> | null {
  if (!isRecord(value)) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
    out[k] = Math.floor(v);
  }
  return out;
}

function sanitizeEquipped(value: unknown): EquippedSlots | null {
  if (!isRecord(value)) return null;
  const out: EquippedSlots = {};
  if (value.weapon !== undefined) {
    if (typeof value.weapon !== 'string') return null;
    if (value.weapon.length > 0) out.weapon = value.weapon;
  }
  if (value.armor !== undefined) {
    if (typeof value.armor !== 'string') return null;
    if (value.armor.length > 0) out.armor = value.armor;
  }
  if (value.accessory !== undefined) {
    if (typeof value.accessory !== 'string') return null;
    if (value.accessory.length > 0) out.accessory = value.accessory;
  }
  return out;
}

function sanitizeAttributes(value: unknown): BaseAttributes {
  if (!isRecord(value)) return { ...DEFAULT_ATTRIBUTES };
  const num = (k: keyof BaseAttributes, fallback: number): number => {
    const raw = value[k];
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : fallback;
  };
  return {
    vit: num('vit', DEFAULT_ATTRIBUTES.vit),
    str: num('str', DEFAULT_ATTRIBUTES.str),
    dex: num('dex', DEFAULT_ATTRIBUTES.dex),
    agi: num('agi', DEFAULT_ATTRIBUTES.agi),
    foc: num('foc', DEFAULT_ATTRIBUTES.foc),
    res: num('res', DEFAULT_ATTRIBUTES.res),
  };
}

export function validateSaveSlotData(raw: unknown, expectedSlotId?: SaveSlotId): SaveSlotData | null {
  if (!isRecord(raw)) return null;

  const deathMode = raw.deathMode;
  if (deathMode !== 'aincrad_hardcore' && deathMode !== 'lethal_standard') {
    return null;
  }

  if (typeof raw.playerName !== 'string' || raw.playerName.trim().length === 0) return null;
  if (typeof raw.currentFloor !== 'number' || !Number.isFinite(raw.currentFloor) || raw.currentFloor < 1) {
    return null;
  }
  if (typeof raw.col !== 'number' || !Number.isFinite(raw.col) || raw.col < 0) return null;
  if (typeof raw.skillPoints !== 'number' || !Number.isFinite(raw.skillPoints) || raw.skillPoints < 0) {
    return null;
  }
  if (!isStringArray(raw.unlockedSkills)) return null;
  if (!isStringArray(raw.discoveredLoreIds)) return null;
  if (!isStringArray(raw.defeatedBossIds)) return null;

  const inventory = sanitizeNumberRecord(raw.inventory);
  if (!inventory) return null;
  const equipped = sanitizeEquipped(raw.equipped);
  if (!equipped) return null;
  const refinements = sanitizeNumberRecord(raw.refinements);
  if (!refinements) return null;
  const bestiaryKills = sanitizeNumberRecord(raw.bestiaryKills);
  if (!bestiaryKills) return null;

  const slotId = expectedSlotId ?? (typeof raw.slotId === 'string' && isSaveSlotId(raw.slotId) ? raw.slotId : 'slot-1');
  const level =
    typeof raw.level === 'number' && Number.isFinite(raw.level) && raw.level >= 1
      ? Math.floor(raw.level)
      : 1;
  const exp =
    typeof raw.exp === 'number' && Number.isFinite(raw.exp) && raw.exp >= 0
      ? Math.floor(raw.exp)
      : 0;
  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt.length > 0
      ? raw.updatedAt
      : new Date().toISOString();
  const isDead = raw.isDead === true;

  return {
    slotId,
    playerName: raw.playerName.trim().slice(0, 32),
    deathMode,
    currentFloor: Math.floor(raw.currentFloor),
    level,
    exp,
    col: Math.floor(raw.col),
    skillPoints: Math.floor(raw.skillPoints),
    attributes: sanitizeAttributes(raw.attributes),
    unlockedSkills: [...raw.unlockedSkills],
    inventory,
    equipped,
    refinements,
    bestiaryKills,
    discoveredLoreIds: [...raw.discoveredLoreIds],
    defeatedBossIds: [...raw.defeatedBossIds],
    isDead,
    updatedAt,
  };
}

export function createDefaultSlotData(
  slotId: SaveSlotId,
  options?: { playerName?: string; deathMode?: DeathMode }
): SaveSlotData {
  const eco = createInitialEconomyState();
  return {
    slotId,
    playerName: options?.playerName ?? 'VANGUARD',
    deathMode: options?.deathMode ?? 'lethal_standard',
    currentFloor: 1,
    level: 1,
    exp: 0,
    col: eco.col,
    skillPoints: DEFAULT_SKILL_POINTS,
    attributes: { ...DEFAULT_ATTRIBUTES },
    unlockedSkills: [...DEFAULT_UNLOCKED_SKILLS],
    inventory: { ...eco.inventory },
    equipped: { ...eco.equipped },
    refinements: { ...eco.refinements },
    bestiaryKills: {},
    discoveredLoreIds: [],
    defeatedBossIds: [],
    isDead: false,
    updatedAt: new Date().toISOString(),
  };
}

export class SaveManager {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? resolveDefaultStorage();
  }

  private getSlotKey(slotId: SaveSlotId): string {
    return `${SAVE_STORAGE_PREFIX}${slotId}`;
  }

  getActiveSlotId(): SaveSlotId {
    const raw = this.storage.getItem(ACTIVE_SLOT_STORAGE_KEY);
    if (raw && isSaveSlotId(raw)) {
      return raw;
    }
    return 'slot-1';
  }

  setActiveSlotId(slotId: SaveSlotId): void {
    this.storage.setItem(ACTIVE_SLOT_STORAGE_KEY, slotId);
  }

  loadSlot(slotId: SaveSlotId): SaveSlotData | null {
    const raw = this.storage.getItem(this.getSlotKey(slotId));
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return validateSaveSlotData(parsed, slotId);
    } catch {
      return null;
    }
  }

  loadOrCreateSlot(slotId: SaveSlotId, defaultDeathMode: DeathMode = 'lethal_standard'): SaveSlotData {
    const existing = this.loadSlot(slotId);
    if (existing) return existing;
    const created = createDefaultSlotData(slotId, { deathMode: defaultDeathMode });
    return this.saveSlot(slotId, created);
  }

  saveSlot(slotId: SaveSlotId, data: SaveSlotData): SaveSlotData {
    const normalized: SaveSlotData = {
      ...data,
      slotId,
      updatedAt: new Date().toISOString(),
      isDead: data.isDead === true,
    };
    this.storage.setItem(this.getSlotKey(slotId), JSON.stringify(normalized));
    return normalized;
  }

  deleteSlot(slotId: SaveSlotId): void {
    this.storage.removeItem(this.getSlotKey(slotId));
  }

  resetSlot(slotId: SaveSlotId, deathMode: DeathMode = 'lethal_standard'): SaveSlotData {
    const fresh = createDefaultSlotData(slotId, { deathMode });
    return this.saveSlot(slotId, fresh);
  }

  listSlots(): Array<{ slotId: SaveSlotId; data: SaveSlotData | null }> {
    return SAVE_SLOT_IDS.map((slotId) => ({
      slotId,
      data: this.loadSlot(slotId),
    }));
  }

  /**
   * Trava permanentemente o slot (isDead: true) se o modo for 'aincrad_hardcore'.
   */
  markHardcoreDeath(slotId: SaveSlotId): SaveSlotData | null {
    const existing = this.loadSlot(slotId);
    if (!existing) return null;
    if (existing.deathMode !== 'aincrad_hardcore') {
      return existing;
    }
    return this.saveSlot(slotId, {
      ...existing,
      isDead: true,
    });
  }

  exportSlotToJson(slotId: SaveSlotId): string {
    const data = this.loadOrCreateSlot(slotId);
    return JSON.stringify(data, null, 2);
  }

  importSlotFromJson(slotId: SaveSlotId, jsonString: string): ImportSlotResult {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      return { success: false, error: 'JSON inválido ou corrompido.' };
    }

    const validated = validateSaveSlotData(parsed, slotId);
    if (!validated) {
      return {
        success: false,
        error: 'Schema de save incompatível. Verifique os campos obrigatórios.',
      };
    }

    const saved = this.saveSlot(slotId, validated);
    return { success: true, data: saved };
  }
}
