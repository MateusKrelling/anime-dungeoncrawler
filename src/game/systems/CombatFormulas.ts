import type { BaseAttributes, DamageResult, DerivedStats } from '@/types/combat';

// --- Constantes de Combate (GDD Seções 2 e 3) ---
export const PARRY_WINDOW_MS = 140;
export const DODGE_IFRAME_START_MS = 20;
export const DODGE_IFRAMES_MS = 180;
export const DODGE_DURATION_MS = 320;
export const DODGE_COOLDOWN_MS = 150;
export const DODGE_DISTANCE_PX = 115;

export const HITSTOP_CRIT_MS = 45;
export const HITSTOP_SKILL_MS = 45;
export const HITSTOP_PARRY_MS = 110;
export const HITSTOP_KILL_MS = 90;

export const EXPOSED_MULTIPLIER = 2.2;
export const EXPOSED_DURATION_MS = 1800;
export const STAGGER_MULTIPLIER = 1.35;
export const STAGGER_DURATION_MS = 1800;
export const STAGGER_BOSS_DURATION_MS = 1400;
export const BLOCK_DAMAGE_MULTIPLIER = 0.3; // 70% de mitigação
export const GUARD_BREAK_MULTIPLIER = 1.4;
export const GUARD_BREAK_DURATION_MS = 1200;

export const STAMINA_COST_LIGHT = 10;
export const STAMINA_COST_HEAVY = 22;
export const STAMINA_COST_DODGE = 22;
export const STAMINA_COST_PARRY = 0;
export const STAMINA_REGEN_DELAY_MS = 650;

export const SP_GAIN_LIGHT_HIT = 6;
export const SP_GAIN_HEAVY_HIT = 12;
export const SP_GAIN_PERFECT_PARRY = 15;

export const POISE_REGEN_DELAY_MS = 3000;
export const POISE_REGEN_RATE_RATIO = 0.15;

export const DEFAULT_PLAYER_ATTRIBUTES: BaseAttributes = {
  vit: 10,
  str: 10,
  dex: 10,
  agi: 10,
  foc: 10,
  res: 8,
};

export interface DerivedStatOptions {
  level?: number;
  equipHp?: number;
  equipStamina?: number;
  equipSp?: number;
  weaponBaseAtk?: number;
  weaponStrScale?: number;
  weaponDexScale?: number;
  armorTotalDef?: number;
  armorPoise?: number;
  passiveCritBonus?: number;
  passiveCritMultBonus?: number;
}

export interface DamageCalcParams {
  attackerAtk: number;
  attackerStr?: number;
  attackerCritRate?: number;
  attackerCritMult?: number;
  motionValue: number;
  skillPowerBonus?: number;
  basePoiseDamage?: number;
  targetDef: number;
  targetCurrentPoise?: number;
  isExposed?: boolean;
  isStaggered?: boolean;
  isBlocking?: boolean;
  isParried?: boolean;
  isGuardBroken?: boolean;
  isUnblockable?: boolean;
  rng?: () => number;
}

/**
 * Calcula os atributos derivados a partir dos atributos base e equipamento.
 * Defaults correspondem ao Jogador Nv. 1 com Espada de Ferro do Novato (ATK 24)
 * e Túnica de Couro Reforçado (DEF 18, Poise +10) conforme GDD Seção 2.2/2.3.
 */
export function computeDerivedStats(
  attrs: BaseAttributes,
  options: DerivedStatOptions = {}
): DerivedStats {
  const level = options.level ?? 1;
  const equipHp = options.equipHp ?? 0;
  const equipStamina = options.equipStamina ?? 0;
  const equipSp = options.equipSp ?? 0;
  const weaponBaseAtk = options.weaponBaseAtk ?? 24;
  const weaponStrScale = options.weaponStrScale ?? 0.7;
  const weaponDexScale = options.weaponDexScale ?? 0.3;
  const armorTotalDef = options.armorTotalDef ?? 18;
  const armorPoise = options.armorPoise ?? 10;
  const passiveCritBonus = options.passiveCritBonus ?? 0;
  const passiveCritMultBonus = options.passiveCritMultBonus ?? 0;

  const maxHp = Math.floor(120 + attrs.vit * 18 + level * 12 + equipHp);
  const maxStamina = Math.floor(80 + attrs.agi * 4 + attrs.vit * 2 + equipStamina);
  const maxSp = Math.floor(60 + attrs.foc * 6 + level * 4 + equipSp);

  const weaponStatBonus = attrs.str * weaponStrScale + attrs.dex * weaponDexScale;
  const atk = Math.floor(weaponBaseAtk + weaponStatBonus * 1.8 + level * 1.5);
  const def = Math.floor(attrs.res * 2.0 + attrs.vit * 0.5 + armorTotalDef);

  const critRate = Math.min(0.65, 0.05 + attrs.dex * 0.008 + passiveCritBonus);
  const critMult = 1.5 + attrs.dex * 0.006 + passiveCritMultBonus;

  const maxPoise = Math.floor(40 + attrs.vit * 2.5 + armorPoise);
  const moveSpeed = Math.min(310, 195 + attrs.agi * 2.2);

  return {
    maxHp,
    maxStamina,
    maxSp,
    atk,
    def,
    critRate,
    critMult,
    maxPoise,
    moveSpeed,
  };
}

/**
 * Curva hiperbólica de defesa: DEF = 100 reduz 50% do dano; nunca anula 100%.
 */
export function computeArmorMitigation(targetDef: number): number {
  return 100 / (100 + Math.max(0, targetDef));
}

/**
 * Dano de postura escalonado com STR do atacante.
 */
export function computePoiseDamage(basePoiseDamage: number, attackerStr: number): number {
  if (basePoiseDamage <= 0) return 0;
  return basePoiseDamage * (1 + Math.max(0, attackerStr) * 0.015);
}

/**
 * Custo de Stamina ao defender um golpe com Bloqueio normal.
 */
export function computeBlockStaminaCost(incomingRawDamage: number, defenderRes: number): number {
  const resFactor = Math.max(0.2, 1 - Math.max(0, defenderRes) * 0.008);
  return Math.max(8, (12 + incomingRawDamage * 0.45) * resFactor);
}

/**
 * Taxa de regeneração de Stamina por segundo (reduzida pela metade enquanto bloqueia).
 */
export function computeStaminaRegenPerSec(agi: number, isBlocking: boolean): number {
  const baseRate = 34 + Math.max(0, agi) * 0.9;
  return isBlocking ? baseRate * 0.5 : baseRate;
}

/**
 * Taxa passiva de regeneração de SP por segundo.
 */
export function computeSpRegenPerSec(foc: number): number {
  return 1.5 + Math.max(0, foc) * 0.15;
}

/**
 * Cálculo completo de dano físico, mitigação de DEF, crítico, multiplicadores
 * situacionais (Exposto 2.2x, Stagger 1.35x, Bloqueio 0.30x, Guard Break 1.40x)
 * e quebra de postura.
 */
export function calculateDamage(params: DamageCalcParams): DamageResult {
  const {
    attackerAtk,
    attackerStr = 0,
    attackerCritRate = 0,
    attackerCritMult = 1.5,
    motionValue,
    skillPowerBonus = 0,
    basePoiseDamage = 0,
    targetDef,
    targetCurrentPoise,
    isExposed = false,
    isStaggered = false,
    isBlocking = false,
    isParried = false,
    isGuardBroken = false,
    isUnblockable = false,
    rng = Math.random,
  } = params;

  // Parry Perfeito anula completamente golpes aparaveis (não-carmesim)
  if (isParried && !isUnblockable) {
    return {
      finalDamage: 0,
      poiseDamage: 0,
      isCrit: false,
      isParried: true,
      isBlocked: false,
      poiseBroken: false,
    };
  }

  const rawDamage = attackerAtk * motionValue * (1 + skillPowerBonus);
  const mitigation = computeArmorMitigation(targetDef);

  const isCrit = rng() < attackerCritRate;
  const critFactor = isCrit ? attackerCritMult : 1.0;
  const exposeMult = isExposed ? EXPOSED_MULTIPLIER : 1.0;
  const staggerMult = isStaggered ? STAGGER_MULTIPLIER : 1.0;
  const effectiveBlock = isBlocking && !isUnblockable;
  const blockMult = effectiveBlock ? BLOCK_DAMAGE_MULTIPLIER : 1.0;
  const guardBreakMult = isGuardBroken ? GUARD_BREAK_MULTIPLIER : 1.0;

  // Variação natural mínima (±4%)
  const variance = 0.96 + rng() * 0.08;

  const finalDamage = Math.max(
    1,
    Math.floor(
      rawDamage *
        mitigation *
        critFactor *
        exposeMult *
        staggerMult *
        blockMult *
        guardBreakMult *
        variance
    )
  );

  const rawPoise = computePoiseDamage(basePoiseDamage, attackerStr);
  const poiseDamage = Math.floor(rawPoise * (effectiveBlock ? 0.35 : 1.0));
  const poiseBroken =
    targetCurrentPoise !== undefined ? targetCurrentPoise - poiseDamage <= 0 && poiseDamage > 0 : false;

  return {
    finalDamage,
    poiseDamage,
    isCrit,
    isParried: false,
    isBlocked: effectiveBlock,
    poiseBroken,
  };
}
