import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_DAMAGE_MULTIPLIER,
  DEFAULT_PLAYER_ATTRIBUTES,
  EXPOSED_MULTIPLIER,
  calculateDamage,
  computeArmorMitigation,
  computeBlockStaminaCost,
  computeDerivedStats,
  computePoiseDamage,
  computeSpRegenPerSec,
  computeStaminaRegenPerSec,
} from '../src/game/systems/CombatFormulas.ts';

describe('CombatFormulas — Fase 1 Vertical Slice', () => {
  describe('computeDerivedStats', () => {
    it('calcula exatamente os atributos derivados do Jogador Nv. 1 conforme GDD Seção 2.2/2.3', () => {
      const stats = computeDerivedStats(DEFAULT_PLAYER_ATTRIBUTES);

      assert.equal(stats.maxHp, 312);
      assert.equal(stats.maxStamina, 140);
      assert.equal(stats.maxSp, 124);
      assert.equal(stats.atk, 43);
      assert.equal(stats.def, 39);
      assert.ok(Math.abs(stats.critRate - 0.13) < 1e-9);
      assert.ok(Math.abs(stats.critMult - 1.56) < 1e-9);
      assert.equal(stats.maxPoise, 75);
      assert.equal(stats.moveSpeed, 217);
    });

    it('respeita caps de critRate (65%) e moveSpeed (310 px/s)', () => {
      const highStats = computeDerivedStats({
        vit: 10,
        str: 10,
        dex: 200,
        agi: 200,
        foc: 10,
        res: 10,
      });

      assert.equal(highStats.critRate, 0.65);
      assert.equal(highStats.moveSpeed, 310);
    });
  });

  describe('computeArmorMitigation', () => {
    it('retorna 1.0 para DEF = 0 e valores negativos (clamped em 0)', () => {
      assert.equal(computeArmorMitigation(0), 1);
      assert.equal(computeArmorMitigation(-25), 1);
    });

    it('segue curva hiperbólica 100 / (100 + DEF) para valores positivos', () => {
      assert.equal(computeArmorMitigation(100), 0.5);
      assert.equal(computeArmorMitigation(300), 0.25);
      assert.ok(Math.abs(computeArmorMitigation(39) - 100 / 139) < 1e-9);
      assert.ok(computeArmorMitigation(10000) > 0);
    });
  });

  describe('calculateDamage', () => {
    const neutralRng = () => 0.5; // sem crit (quando critRate < 0.5) e variance = 1.00

    it('a) Ataque leve normal (sem crit, sem parry)', () => {
      const result = calculateDamage({
        attackerAtk: 43,
        attackerStr: 10,
        attackerCritRate: 0.13,
        attackerCritMult: 1.56,
        motionValue: 1.0,
        basePoiseDamage: 18,
        targetDef: 18, // Batedor Kobold
        targetCurrentPoise: 45,
        rng: neutralRng,
      });

      // Math.floor(43 * 1.0 * (100 / 118) * 1.0) = Math.floor(36.4406...) = 36
      assert.equal(result.finalDamage, 36);
      assert.equal(result.isCrit, false);
      assert.equal(result.isParried, false);
      assert.equal(result.isBlocked, false);
      assert.equal(result.poiseBroken, false);
      // Math.floor(18 * (1 + 10 * 0.015)) = Math.floor(20.7) = 20
      assert.equal(result.poiseDamage, 20);
    });

    it('b) Acerto crítico garantido (rng: () => 0)', () => {
      const result = calculateDamage({
        attackerAtk: 43,
        attackerStr: 10,
        attackerCritRate: 0.13,
        attackerCritMult: 1.56,
        motionValue: 1.0,
        targetDef: 18,
        rng: () => 0, // crit garantido + variance = 0.96
      });

      const expected = Math.floor(43 * 1.0 * (100 / 118) * 1.56 * 0.96);
      assert.equal(result.isCrit, true);
      assert.equal(result.finalDamage, expected);
    });

    it('c) Sword Skill (multiplicador 1.85)', () => {
      const lightResult = calculateDamage({
        attackerAtk: 43,
        attackerCritRate: 0.13,
        motionValue: 1.0,
        targetDef: 18,
        rng: neutralRng,
      });

      const skillResult = calculateDamage({
        attackerAtk: 43,
        attackerCritRate: 0.13,
        motionValue: 1.85,
        targetDef: 18,
        rng: neutralRng,
      });

      const expected = Math.floor(43 * 1.85 * (100 / 118));
      assert.equal(skillResult.isCrit, false);
      assert.equal(skillResult.finalDamage, expected);
      assert.ok(skillResult.finalDamage > lightResult.finalDamage);
    });

    it('d) Inimigo Exposto pós-Parry Perfeito (2.2x de dano)', () => {
      const normalResult = calculateDamage({
        attackerAtk: 43,
        attackerCritRate: 0.13,
        motionValue: 1.0,
        targetDef: 18,
        isExposed: false,
        rng: neutralRng,
      });

      const exposedResult = calculateDamage({
        attackerAtk: 43,
        attackerCritRate: 0.13,
        motionValue: 1.0,
        targetDef: 18,
        isExposed: true,
        rng: neutralRng,
      });

      const expected = Math.floor(43 * 1.0 * (100 / 118) * EXPOSED_MULTIPLIER);
      assert.equal(EXPOSED_MULTIPLIER, 2.2);
      assert.equal(exposedResult.finalDamage, expected);
      assert.ok(exposedResult.finalDamage >= Math.floor(normalResult.finalDamage * 2.1));
    });

    it('e) Bloqueio normal (70% de redução) vs. ataque carmesim indefensável (ignora bloqueio)', () => {
      const unblocked = calculateDamage({
        attackerAtk: 108,
        motionValue: 1.0,
        targetDef: 39,
        isBlocking: false,
        isUnblockable: false,
        rng: neutralRng,
      });

      const blocked = calculateDamage({
        attackerAtk: 108,
        motionValue: 1.0,
        targetDef: 39,
        isBlocking: true,
        isUnblockable: false,
        rng: neutralRng,
      });

      const crimsonVsBlock = calculateDamage({
        attackerAtk: 108,
        motionValue: 1.0,
        targetDef: 39,
        isBlocking: true,
        isUnblockable: true,
        rng: neutralRng,
      });

      assert.equal(BLOCK_DAMAGE_MULTIPLIER, 0.3);
      assert.equal(blocked.isBlocked, true);
      assert.equal(
        blocked.finalDamage,
        Math.floor(108 * (100 / 139) * BLOCK_DAMAGE_MULTIPLIER)
      );

      // Ataque carmesim ignora o bloqueio e aplica dano integral
      assert.equal(crimsonVsBlock.isBlocked, false);
      assert.equal(crimsonVsBlock.finalDamage, unblocked.finalDamage);
    });

    it('f) Quebra de postura (poiseBroken: true quando poiseDamage >= currentPoise)', () => {
      const notBroken = calculateDamage({
        attackerAtk: 43,
        attackerStr: 10,
        motionValue: 1.0,
        basePoiseDamage: 20, // floor(20 * 1.15) = 23
        targetDef: 18,
        targetCurrentPoise: 45,
        rng: neutralRng,
      });

      const broken = calculateDamage({
        attackerAtk: 43,
        attackerStr: 10,
        motionValue: 1.65,
        basePoiseDamage: 40, // floor(40 * 1.15) = 46 >= 45
        targetDef: 18,
        targetCurrentPoise: 45,
        rng: neutralRng,
      });

      assert.equal(notBroken.poiseDamage, 23);
      assert.equal(notBroken.poiseBroken, false);
      assert.equal(broken.poiseDamage, 46);
      assert.equal(broken.poiseBroken, true);
    });

    it('Parry Perfeito anula completamente ataques aparaveis (não-carmesim)', () => {
      const parried = calculateDamage({
        attackerAtk: 108,
        motionValue: 1.0,
        basePoiseDamage: 30,
        targetDef: 39,
        isParried: true,
        isUnblockable: false,
        rng: neutralRng,
      });

      assert.equal(parried.isParried, true);
      assert.equal(parried.finalDamage, 0);
      assert.equal(parried.poiseDamage, 0);
      assert.equal(parried.poiseBroken, false);
    });
  });

  describe('Fórmulas auxiliares de postura, stamina e SP', () => {
    it('calcula poiseDamage, blockStaminaCost, staminaRegen e spRegen conforme GDD', () => {
      assert.ok(Math.abs(computePoiseDamage(40, 10) - 46) < 1e-9);
      assert.equal(computePoiseDamage(0, 10), 0);

      // Block stamina cost: (12 + 108 * 0.45) * (1 - 8 * 0.008) = 60.6 * 0.936 = 56.7216
      assert.ok(Math.abs(computeBlockStaminaCost(108, 8) - 56.7216) < 1e-9);

      // Stamina regen: 34 + 10 * 0.9 = 43 (metade bloqueando = 21.5)
      assert.equal(computeStaminaRegenPerSec(10, false), 43);
      assert.equal(computeStaminaRegenPerSec(10, true), 21.5);

      // SP regen: 1.5 + 10 * 0.15 = 3.0
      assert.equal(computeSpRegenPerSec(10), 3.0);
    });
  });
});
