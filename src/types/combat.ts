export type DeathMode = 'aincrad_hardcore' | 'lethal_standard';

export type WeaponClass =
  | 'one_handed_sword'
  | 'rapier'
  | 'two_handed_sword'
  | 'spear'
  | 'axe'
  | 'daggers'
  | 'shield'
  | 'dual_blades';

export interface BaseAttributes {
  vit: number;
  str: number;
  dex: number;
  agi: number;
  foc: number;
  res: number;
}

export interface DerivedStats {
  maxHp: number;
  maxStamina: number;
  maxSp: number;
  atk: number;
  def: number;
  critRate: number;
  critMult: number;
  maxPoise: number;
  moveSpeed: number;
}

export interface CombatantResources {
  hp: number;
  stamina: number;
  sp: number;
  poise: number;
}

export type DamageType = 'slash' | 'pierce' | 'blunt' | 'true';

export interface AttackSpec {
  id: string;
  name: string;
  multiplier: number;
  poiseDamage: number;
  staminaCost: number;
  spCost: number;
  damageType: DamageType;
  startupMs: number;
  activeMs: number;
  recoveryMs: number;
  isSwordSkill: boolean;
  trailColor?: string;
}

export interface DamageResult {
  finalDamage: number;
  poiseDamage: number;
  isCrit: boolean;
  isParried: boolean;
  isBlocked: boolean;
  poiseBroken: boolean;
}
