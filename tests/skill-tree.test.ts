import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SkillTreeEngine,
  type SkillBuildState,
} from '../src/game/systems/SkillTreeEngine.ts';
import type { SkillBranch, SkillTreeData } from '../src/types/skills.ts';

const skillsJsonUrl = new URL('../src/data/skills.json', import.meta.url);
const skillsData: SkillTreeData = JSON.parse(readFileSync(skillsJsonUrl, 'utf-8'));

describe('SkillTreeEngine — Fase 2 Árvore de Habilidades Gigante', () => {
  const engine = new SkillTreeEngine(skillsData);

  describe('Integridade do grafo (src/data/skills.json)', () => {
    it('contém exatamente 48 nós (12 por ramo), sem IDs duplicados, sem pré-requisitos inexistentes e sem ciclos', () => {
      const allNodes = engine.getAllNodes();
      assert.equal(allNodes.length, 48);

      const idSet = new Set<string>();
      const branchCounts: Record<SkillBranch, number> = {
        weapon_mastery: 0,
        combat_arts: 0,
        survival_exploration: 0,
        passives_synergies: 0,
      };

      for (const node of allNodes) {
        assert.equal(idSet.has(node.id), false, `ID duplicado encontrado: ${node.id}`);
        idSet.add(node.id);
        branchCounts[node.branch] += 1;
      }

      assert.equal(branchCounts.weapon_mastery, 12);
      assert.equal(branchCounts.combat_arts, 12);
      assert.equal(branchCounts.survival_exploration, 12);
      assert.equal(branchCounts.passives_synergies, 12);

      // Todos os pré-requisitos existem no grafo
      for (const node of allNodes) {
        for (const prereqId of node.prerequisites) {
          assert.ok(
            idSet.has(prereqId),
            `Nó "${node.id}" referencia pré-requisito inexistente "${prereqId}"`
          );
        }
      }

      // Verificação independente de aciclicidade (Kahn / ordenação topológica)
      const inDegree = new Map<string, number>();
      const adj = new Map<string, string[]>();
      for (const node of allNodes) {
        inDegree.set(node.id, node.prerequisites.length);
        adj.set(node.id, []);
      }
      for (const node of allNodes) {
        for (const prereqId of node.prerequisites) {
          adj.get(prereqId)?.push(node.id);
        }
      }

      const queue: string[] = [];
      for (const [id, deg] of inDegree.entries()) {
        if (deg === 0) queue.push(id);
      }

      let visitedCount = 0;
      while (queue.length > 0) {
        const current = queue.shift()!;
        visitedCount += 1;
        for (const next of adj.get(current) ?? []) {
          const nextDeg = (inDegree.get(next) ?? 0) - 1;
          inDegree.set(next, nextDeg);
          if (nextDeg === 0) queue.push(next);
        }
      }
      assert.equal(visitedCount, allNodes.length, 'Ciclo detectado no grafo de habilidades');
    });

    it('rejeita dados inválidos no construtor (ID duplicado, pré-requisito inexistente e ciclo)', () => {
      const sampleNode = skillsData.nodes[0]!;

      assert.throws(() => {
        new SkillTreeEngine({
          schemaVersion: 1,
          nodes: [sampleNode, { ...sampleNode }],
        });
      }, /duplicado/i);

      assert.throws(() => {
        new SkillTreeEngine({
          schemaVersion: 1,
          nodes: [{ ...sampleNode, id: 'n1', prerequisites: ['inexistente'] }],
        });
      }, /inexistente/i);

      assert.throws(() => {
        new SkillTreeEngine({
          schemaVersion: 1,
          nodes: [
            { ...sampleNode, id: 'a', prerequisites: ['b'] },
            { ...sampleNode, id: 'b', prerequisites: ['a'] },
          ],
        });
      }, /ciclo/i);
    });
  });

  describe('canUnlock e unlock', () => {
    it('permite desbloquear nó raiz quando há pontos suficientes e atualiza o estado imutavelmente', () => {
      const initialState: SkillBuildState = {
        unlockedIds: [],
        availablePoints: 5,
        spentPoints: 0,
      };

      const check = engine.canUnlock('weapon-sword-1h', initialState.unlockedIds, initialState.availablePoints);
      assert.equal(check.ok, true);

      const res = engine.unlock('weapon-sword-1h', initialState);
      assert.equal(res.success, true);
      assert.deepEqual(res.state.unlockedIds, ['weapon-sword-1h']);
      assert.equal(res.state.availablePoints, 4);
      assert.equal(res.state.spentPoints, 1);

      // Estado original não foi mutado
      assert.deepEqual(initialState.unlockedIds, []);
      assert.equal(initialState.availablePoints, 5);
      assert.equal(initialState.spentPoints, 0);
    });

    it('recusa nós já desbloqueados, inexistentes, sem pré-requisitos ou sem pontos suficientes', () => {
      const baseState: SkillBuildState = {
        unlockedIds: ['weapon-sword-1h'],
        availablePoints: 1,
        spentPoints: 1,
      };

      // Já desbloqueado
      const alreadyUnlocked = engine.canUnlock('weapon-sword-1h', baseState.unlockedIds, baseState.availablePoints);
      assert.equal(alreadyUnlocked.ok, false);
      const unlockDup = engine.unlock('weapon-sword-1h', baseState);
      assert.equal(unlockDup.success, false);
      assert.equal(unlockDup.state, baseState);

      // Inexistente
      const missingNode = engine.canUnlock('skill-nao-existe', baseState.unlockedIds, 10);
      assert.equal(missingNode.ok, false);

      // Sem pré-requisitos (weapon-spear requer weapon-rapier)
      const missingPrereq = engine.canUnlock('weapon-spear', baseState.unlockedIds, 10);
      assert.equal(missingPrereq.ok, false);
      assert.match(missingPrereq.reason ?? '', /Requer:/);
      const unlockNoPrereq = engine.unlock('weapon-spear', {
        ...baseState,
        availablePoints: 10,
      });
      assert.equal(unlockNoPrereq.success, false);

      // Pré-requisito satisfeito (weapon-sword-1h), mas pontos insuficientes (weapon-blade-tempo custa 2)
      const noPoints = engine.canUnlock('weapon-blade-tempo', baseState.unlockedIds, 1);
      assert.equal(noPoints.ok, false);
      assert.match(noPoints.reason ?? '', /insuficientes/i);
      const unlockNoPoints = engine.unlock('weapon-blade-tempo', baseState);
      assert.equal(unlockNoPoints.success, false);
      assert.equal(unlockNoPoints.state.spentPoints, 1);

      // Com pontos suficientes (2), weapon-blade-tempo desbloqueia
      const unlockOk = engine.unlock('weapon-blade-tempo', {
        ...baseState,
        availablePoints: 2,
      });
      assert.equal(unlockOk.success, true);
      assert.equal(unlockOk.state.availablePoints, 0);
      assert.equal(unlockOk.state.spentPoints, 3);
      assert.ok(unlockOk.state.unlockedIds.includes('weapon-blade-tempo'));
    });
  });

  describe('getPrerequisiteChain', () => {
    it('retorna a cadeia completa de ancestrais de skill-starburst-tempest incluindo weapon-dual-blades e skill-vorpal-strike', () => {
      const chain = engine.getPrerequisiteChain('skill-starburst-tempest');

      const expectedAncestors = [
        'weapon-dual-blades',
        'weapon-blade-tempo',
        'weapon-sword-1h',
        'passive-parry-surge',
        'skill-vorpal-strike',
        'skill-sonic-leap',
        'skill-slant',
      ];

      assert.equal(chain.has('skill-starburst-tempest'), false);
      for (const ancestorId of expectedAncestors) {
        assert.ok(chain.has(ancestorId), `Esperava "${ancestorId}" na cadeia de pré-requisitos`);
      }
      assert.equal(chain.size, expectedAncestors.length);
    });
  });

  describe('searchAndFilter', () => {
    it('filtra corretamente por ramo e busca por termo (case-insensitive e sem acentos)', () => {
      // Sem filtro retorna todos os 48 nós
      assert.equal(engine.searchAndFilter('', 'all').size, 48);

      // Filtro apenas por ramo retorna 12 nós cada
      assert.equal(engine.searchAndFilter('', 'weapon_mastery').size, 12);
      assert.equal(engine.searchAndFilter('', 'combat_arts').size, 12);
      assert.equal(engine.searchAndFilter('', 'survival_exploration').size, 12);
      assert.equal(engine.searchAndFilter('', 'passives_synergies').size, 12);

      // Busca por termo sem acento encontra "Corte Oblíquo (Slant)"
      const slantMatches = engine.searchAndFilter('corte obliquo', 'all');
      assert.ok(slantMatches.has('skill-slant'));

      // Busca por termo "vorpal" em combat_arts encontra skill-vorpal-strike
      const vorpalCombat = engine.searchAndFilter('vorpal', 'combat_arts');
      assert.equal(vorpalCombat.size, 1);
      assert.ok(vorpalCombat.has('skill-vorpal-strike'));

      // Mesmo termo em outro ramo não retorna resultados
      const vorpalOtherBranch = engine.searchAndFilter('vorpal', 'survival_exploration');
      assert.equal(vorpalOtherBranch.size, 0);

      // Busca por "parry" em passives_synergies encontra passive-parry-surge e passive-riposte-mastery
      const parryPassives = engine.searchAndFilter('parry', 'passives_synergies');
      assert.ok(parryPassives.has('passive-parry-surge'));
      assert.ok(parryPassives.has('passive-riposte-mastery'));
      assert.equal(parryPassives.has('weapon-shield'), false);
    });
  });

  describe('computeSkillBonuses', () => {
    it('retorna bônus zerados para build vazia', () => {
      const empty = engine.computeSkillBonuses([]);
      assert.equal(empty.atkPercent, 0);
      assert.equal(empty.critRateBonus, 0);
      assert.equal(empty.maxHpFlat, 0);
      assert.equal(empty.maxSpFlat, 0);
      assert.equal(empty.maxStaminaFlat, 0);
      assert.equal(empty.parryStaminaRecover, 0);
      assert.equal(empty.lowHpDamageBonus, 0);
      assert.equal(empty.bleedOnCrit, false);
      assert.equal(empty.skillConnectEnabled, false);
      assert.deepEqual(empty.unlockedActiveSkillIds, []);
    });

    it('agrega corretamente ATK%, CritRate, HP/SP/Stamina, parryStaminaRecover, lowHpDamageBonus, bleedOnCrit, skillConnectEnabled e unlockedActiveSkillIds', () => {
      const unlocked = [
        'weapon-sword-1h',        // atkPercent +0.10, lightRecoveryReduce +0.10
        'weapon-blade-tempo',     // atkPercent +0.12, maxStaminaFlat +15
        'weapon-rapier',          // critRateBonus +0.12, moveSpeedPercent +0.05
        'weapon-dual-blades',     // dualBladesEnabled, atkPercent +0.30, critRateBonus +0.10, moveSpeedPercent +0.10
        'skill-slant',            // active, skillDamagePercent +0.05
        'skill-horizontal-square',// active, skillDamagePercent +0.08, maxSpFlat +12
        'surv-trap-sense',        // maxHpFlat +20
        'surv-crystal-affinity',  // maxHpFlat +30
        'surv-alchemy-basics',    // maxHpPercent +0.08
        'surv-enemy-scan',        // active, maxSpFlat +15
        'surv-quiet-step',        // moveSpeedPercent +0.06, maxStaminaFlat +15
        'passive-parry-surge',    // parryStaminaRecover +35, parrySpBonus +10
        'passive-bleed-edge',     // bleedOnCrit = true, critRateBonus +0.04
        'passive-crimson-resolve',// lowHpDamageBonus +0.22, lowHpCritRateBonus +0.15, lowHpMoveSpeedBonus +0.12
        'passive-skill-connect',  // skillConnectEnabled = true, skillDamagePercent +0.10
        // Duplicata intencional para garantir deduplicação
        'weapon-sword-1h',
      ];

      const bonuses = engine.computeSkillBonuses(unlocked);

      // ATK%: 0.10 + 0.12 + 0.30 = 0.52
      assert.ok(Math.abs(bonuses.atkPercent - 0.52) < 1e-9);
      // CritRate: 0.12 + 0.10 + 0.04 = 0.26
      assert.ok(Math.abs(bonuses.critRateBonus - 0.26) < 1e-9);
      // HP / SP / Stamina
      assert.equal(bonuses.maxHpFlat, 50);
      assert.ok(Math.abs(bonuses.maxHpPercent - 0.08) < 1e-9);
      assert.equal(bonuses.maxSpFlat, 27);
      assert.equal(bonuses.maxStaminaFlat, 30);
      // Parry & Low HP
      assert.equal(bonuses.parryStaminaRecover, 35);
      assert.equal(bonuses.parrySpBonus, 10);
      assert.ok(Math.abs(bonuses.lowHpDamageBonus - 0.22) < 1e-9);
      assert.ok(Math.abs(bonuses.lowHpCritRateBonus - 0.15) < 1e-9);
      assert.ok(Math.abs(bonuses.lowHpMoveSpeedBonus - 0.12) < 1e-9);
      // Flags especiais
      assert.equal(bonuses.bleedOnCrit, true);
      assert.equal(bonuses.skillConnectEnabled, true);
      assert.equal(bonuses.dualBladesEnabled, true);
      // Active skills desbloqueadas
      assert.deepEqual(bonuses.unlockedActiveSkillIds, [
        'skill-slant',
        'skill-horizontal-square',
        'surv-enemy-scan',
      ]);
    });
  });

  describe('resetBuild', () => {
    it('devolve todos os pontos gastos e restaura o estado base', () => {
      let state: SkillBuildState = {
        unlockedIds: ['weapon-sword-1h', 'skill-slant'],
        availablePoints: 10,
        spentPoints: 0,
      };

      const step1 = engine.unlock('weapon-blade-tempo', state); // cost 2
      assert.equal(step1.success, true);
      state = step1.state;

      const step2 = engine.unlock('passive-parry-surge', state); // cost 1
      assert.equal(step2.success, true);
      state = step2.state;

      const step3 = engine.unlock('weapon-dual-blades', state); // cost 4
      assert.equal(step3.success, true);
      state = step3.state;

      assert.equal(state.availablePoints, 3);
      assert.equal(state.spentPoints, 7);

      const reset = engine.resetBuild(state, ['weapon-sword-1h', 'skill-slant', 'id-invalido']);
      assert.deepEqual(reset.unlockedIds, ['weapon-sword-1h', 'skill-slant']);
      assert.equal(reset.availablePoints, 10);
      assert.equal(reset.spentPoints, 0);

      // Reset sem defaults restaura para lista vazia
      const resetEmpty = engine.resetBuild(state);
      assert.deepEqual(resetEmpty.unlockedIds, []);
      assert.equal(resetEmpty.availablePoints, 10);
      assert.equal(resetEmpty.spentPoints, 0);
    });
  });
});
