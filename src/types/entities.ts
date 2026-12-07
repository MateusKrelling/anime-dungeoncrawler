import type { BaseAttributes, DeathMode, WeaponClass } from './combat';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type ItemCategory = 'weapon' | 'armor' | 'accessory' | 'consumable' | 'material' | 'key';

export interface ItemDefinition {
  id: string;
  name: string;
  category: ItemCategory;
  rarity: ItemRarity;
  weaponClass?: WeaponClass;
  valueCol: number;
  atkBonus?: number;
  defBonus?: number;
  description: string;
  iconAssetId?: string;
}

export interface EnemyDefinition {
  id: string;
  name: string;
  floor: number;
  tier: 'common' | 'elite';
  maxHp: number;
  atk: number;
  def: number;
  poise: number;
  moveSpeed: number;
  expReward: number;
  colReward: number;
  spriteAssetId: string;
  telegraphMs: number;
}

export interface BossPhaseDefinition {
  phaseIndex: number;
  barColor: string;
  hpBarValue: number;
  attackPatterns: string[];
  speedMultiplier: number;
}

export interface BossDefinition {
  id: string;
  name: string;
  title: string;
  floor: number;
  totalBars: number;
  phases: BossPhaseDefinition[];
  spriteAssetId: string;
  lastAttackBonusItemId: string;
}

export interface EquippedSlots {
  weapon?: string;
  armor?: string;
  accessory?: string;
}

export interface SaveSlotData {
  slotId: string;
  playerName: string;
  deathMode: DeathMode;
  currentFloor: number;
  level: number;
  exp: number;
  col: number;
  skillPoints: number;
  attributes: BaseAttributes;
  unlockedSkills: string[];
  inventory: Record<string, number>;
  equipped: EquippedSlots;
  refinements: Record<string, number>;
  bestiaryKills: Record<string, number>;
  discoveredLoreIds: string[];
  defeatedBossIds: string[];
  updatedAt: string;
  isDead?: boolean;
}
