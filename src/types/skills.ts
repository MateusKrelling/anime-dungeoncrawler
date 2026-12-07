import type { WeaponClass } from './combat';

export type SkillBranch =
  | 'weapon_mastery'
  | 'combat_arts'
  | 'survival_exploration'
  | 'passives_synergies';

export type SkillNodeType = 'active' | 'passive' | 'mastery' | 'keystone';

export interface SkillModifier {
  stat: string;
  mode: 'flat' | 'percent' | 'special';
  value: number;
  condition?: string;
}

export interface SkillNode {
  id: string;
  name: string;
  branch: SkillBranch;
  type: SkillNodeType;
  weaponClass?: WeaponClass;
  cost: number;
  prerequisites: string[];
  spCost?: number;
  cooldownMs?: number;
  position: { x: number; y: number };
  iconAssetId?: string;
  description: string;
  modifiers: SkillModifier[];
}

export interface SkillTreeData {
  schemaVersion: 1;
  nodes: SkillNode[];
}
