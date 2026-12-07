import type { SkillBranch, SkillNode, SkillTreeData } from '@/types/skills';

export interface SkillEdge {
  from: string;
  to: string;
}

export interface SkillBuildState {
  unlockedIds: string[];
  availablePoints: number;
  spentPoints: number;
}

export interface CanUnlockResult {
  ok: boolean;
  reason?: string;
}

export interface UnlockResult {
  success: boolean;
  state: SkillBuildState;
  reason?: string;
}

export interface AggregatedSkillBonuses {
  atkPercent: number;
  defPercent: number;
  maxHpFlat: number;
  maxHpPercent: number;
  maxStaminaFlat: number;
  maxSpFlat: number;
  critRateBonus: number;
  critMultBonus: number;
  moveSpeedPercent: number;
  poiseDamagePercent: number;
  skillDamagePercent: number;
  armorPenPercent: number;
  lightStaminaDiscount: number;
  lightRecoveryReduce: number;
  blockMitigationBonus: number;
  parryWindowBonusMs: number;
  parryStaminaRecover: number;
  parrySpBonus: number;
  exposeMultBonus: number;
  exposeDurationBonusMs: number;
  lowHpDamageBonus: number;
  lowHpCritRateBonus: number;
  lowHpMoveSpeedBonus: number;
  bleedOnCrit: boolean;
  hemorrhageBurstMult: number;
  multiEnemyDefBonus: number;
  multiEnemyDamageBonus: number;
  evasiveFocusSpGain: number;
  evasiveFocusAtkBonus: number;
  staggerStaminaRecover: number;
  staggerCooldownReduceMs: number;
  lastAttackerDamageBonus: number;
  skillConnectEnabled: boolean;
  ironWillEnabled: boolean;
  dualBladesEnabled: boolean;
  unlockedActiveSkillIds: string[];
}

export function createEmptySkillBonuses(): AggregatedSkillBonuses {
  return {
    atkPercent: 0,
    defPercent: 0,
    maxHpFlat: 0,
    maxHpPercent: 0,
    maxStaminaFlat: 0,
    maxSpFlat: 0,
    critRateBonus: 0,
    critMultBonus: 0,
    moveSpeedPercent: 0,
    poiseDamagePercent: 0,
    skillDamagePercent: 0,
    armorPenPercent: 0,
    lightStaminaDiscount: 0,
    lightRecoveryReduce: 0,
    blockMitigationBonus: 0,
    parryWindowBonusMs: 0,
    parryStaminaRecover: 0,
    parrySpBonus: 0,
    exposeMultBonus: 0,
    exposeDurationBonusMs: 0,
    lowHpDamageBonus: 0,
    lowHpCritRateBonus: 0,
    lowHpMoveSpeedBonus: 0,
    bleedOnCrit: false,
    hemorrhageBurstMult: 0,
    multiEnemyDefBonus: 0,
    multiEnemyDamageBonus: 0,
    evasiveFocusSpGain: 0,
    evasiveFocusAtkBonus: 0,
    staggerStaminaRecover: 0,
    staggerCooldownReduceMs: 0,
    lastAttackerDamageBonus: 0,
    skillConnectEnabled: false,
    ironWillEnabled: false,
    dualBladesEnabled: false,
    unlockedActiveSkillIds: [],
  };
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export class SkillTreeEngine {
  private readonly nodesById = new Map<string, SkillNode>();
  private readonly nodes: readonly SkillNode[];
  private readonly edges: readonly SkillEdge[];
  private readonly dependentsById = new Map<string, string[]>();

  constructor(data: SkillTreeData) {
    this.nodes = data.nodes.slice();

    for (const node of this.nodes) {
      if (this.nodesById.has(node.id)) {
        throw new Error(`SkillTreeEngine: ID de habilidade duplicado "${node.id}".`);
      }
      this.nodesById.set(node.id, node);
      this.dependentsById.set(node.id, []);
    }

    const builtEdges: SkillEdge[] = [];
    for (const node of this.nodes) {
      for (const prereqId of node.prerequisites) {
        if (!this.nodesById.has(prereqId)) {
          throw new Error(
            `SkillTreeEngine: Nó "${node.id}" referencia pré-requisito inexistente "${prereqId}".`
          );
        }
        builtEdges.push({ from: prereqId, to: node.id });
        const depList = this.dependentsById.get(prereqId);
        if (depList) {
          depList.push(node.id);
        }
      }
    }
    this.edges = builtEdges;

    this.validateAcyclic();
  }

  private validateAcyclic(): void {
    // 0 = unvisited, 1 = visiting, 2 = visited
    const state = new Map<string, number>();

    const dfs = (nodeId: string): void => {
      state.set(nodeId, 1);
      const node = this.nodesById.get(nodeId);
      if (node) {
        for (const prereqId of node.prerequisites) {
          const nextState = state.get(prereqId) ?? 0;
          if (nextState === 1) {
            throw new Error(
              `SkillTreeEngine: Ciclo detectado envolvendo "${nodeId}" -> "${prereqId}".`
            );
          }
          if (nextState === 0) {
            dfs(prereqId);
          }
        }
      }
      state.set(nodeId, 2);
    };

    for (const node of this.nodes) {
      if ((state.get(node.id) ?? 0) === 0) {
        dfs(node.id);
      }
    }
  }

  getNode(id: string): SkillNode | undefined {
    return this.nodesById.get(id);
  }

  getAllNodes(): readonly SkillNode[] {
    return this.nodes;
  }

  getEdges(): readonly SkillEdge[] {
    return this.edges;
  }

  canUnlock(
    nodeId: string,
    unlockedIds: Iterable<string>,
    availablePoints: number
  ): CanUnlockResult {
    const node = this.nodesById.get(nodeId);
    if (!node) {
      return { ok: false, reason: 'Habilidade não encontrada.' };
    }

    const unlockedSet = unlockedIds instanceof Set ? unlockedIds : new Set(unlockedIds);
    if (unlockedSet.has(nodeId)) {
      return { ok: false, reason: 'Habilidade já desbloqueada.' };
    }

    const missingPrereqs: string[] = [];
    for (const prereqId of node.prerequisites) {
      if (!unlockedSet.has(prereqId)) {
        const prereqNode = this.nodesById.get(prereqId);
        missingPrereqs.push(prereqNode ? prereqNode.name : prereqId);
      }
    }

    if (missingPrereqs.length > 0) {
      return {
        ok: false,
        reason: `Requer: ${missingPrereqs.join(', ')}.`,
      };
    }

    if (availablePoints < node.cost) {
      return {
        ok: false,
        reason: `Pontos insuficientes (${availablePoints}/${node.cost}).`,
      };
    }

    return { ok: true };
  }

  unlock(nodeId: string, state: SkillBuildState): UnlockResult {
    const check = this.canUnlock(nodeId, state.unlockedIds, state.availablePoints);
    if (!check.ok) {
      return {
        success: false,
        state,
        reason: check.reason,
      };
    }

    const node = this.nodesById.get(nodeId);
    if (!node) {
      return {
        success: false,
        state,
        reason: 'Habilidade não encontrada.',
      };
    }

    const nextState: SkillBuildState = {
      unlockedIds: [...state.unlockedIds, nodeId],
      availablePoints: state.availablePoints - node.cost,
      spentPoints: state.spentPoints + node.cost,
    };

    return {
      success: true,
      state: nextState,
    };
  }

  resetBuild(
    state: SkillBuildState,
    defaultUnlockedIds: readonly string[] = []
  ): SkillBuildState {
    const validDefaults = defaultUnlockedIds.filter((id) => this.nodesById.has(id));
    return {
      unlockedIds: [...validDefaults],
      availablePoints: state.availablePoints + state.spentPoints,
      spentPoints: 0,
    };
  }

  /**
   * Retorna todos os ancestrais (pré-requisitos diretos e indiretos) até as raízes.
   */
  getPrerequisiteChain(nodeId: string): Set<string> {
    const chain = new Set<string>();
    const stack: string[] = [];

    const startNode = this.nodesById.get(nodeId);
    if (!startNode) return chain;

    for (const prereqId of startNode.prerequisites) {
      stack.push(prereqId);
    }

    while (stack.length > 0) {
      const currentId = stack.pop();
      if (!currentId || chain.has(currentId)) continue;
      chain.add(currentId);
      const currentNode = this.nodesById.get(currentId);
      if (currentNode) {
        for (const parentId of currentNode.prerequisites) {
          if (!chain.has(parentId)) {
            stack.push(parentId);
          }
        }
      }
    }

    return chain;
  }

  /**
   * Retorna todos os nós dependentes (diretos e indiretos) de um determinado nó.
   */
  getDependentNodes(nodeId: string): Set<string> {
    const dependents = new Set<string>();
    const stack: string[] = [...(this.dependentsById.get(nodeId) ?? [])];

    while (stack.length > 0) {
      const currentId = stack.pop();
      if (!currentId || dependents.has(currentId)) continue;
      dependents.add(currentId);
      const children = this.dependentsById.get(currentId);
      if (children) {
        for (const childId of children) {
          if (!dependents.has(childId)) {
            stack.push(childId);
          }
        }
      }
    }

    return dependents;
  }

  searchAndFilter(query: string, branch: SkillBranch | 'all'): Set<string> {
    const normalizedQuery = normalizeSearchText(query);
    const matches = new Set<string>();

    for (const node of this.nodes) {
      if (branch !== 'all' && node.branch !== branch) {
        continue;
      }

      if (normalizedQuery.length === 0) {
        matches.add(node.id);
        continue;
      }

      const haystack = normalizeSearchText(
        `${node.name} ${node.description} ${node.id} ${node.type} ${node.weaponClass ?? ''}`
      );
      if (haystack.includes(normalizedQuery)) {
        matches.add(node.id);
      }
    }

    return matches;
  }

  computeSkillBonuses(unlockedIds: Iterable<string>): AggregatedSkillBonuses {
    const bonuses = createEmptySkillBonuses();
    const seen = new Set<string>();

    for (const id of unlockedIds) {
      if (seen.has(id)) continue;
      seen.add(id);

      const node = this.nodesById.get(id);
      if (!node) continue;

      if (node.type === 'active' || node.spCost !== undefined) {
        bonuses.unlockedActiveSkillIds.push(node.id);
      }

      for (const mod of node.modifiers) {
        switch (mod.stat) {
          case 'atkPercent':
            bonuses.atkPercent += mod.value;
            break;
          case 'defPercent':
            bonuses.defPercent += mod.value;
            break;
          case 'maxHpFlat':
            bonuses.maxHpFlat += mod.value;
            break;
          case 'maxHpPercent':
            bonuses.maxHpPercent += mod.value;
            break;
          case 'maxStaminaFlat':
            bonuses.maxStaminaFlat += mod.value;
            break;
          case 'maxSpFlat':
            bonuses.maxSpFlat += mod.value;
            break;
          case 'critRateBonus':
            bonuses.critRateBonus += mod.value;
            break;
          case 'critMultBonus':
            bonuses.critMultBonus += mod.value;
            break;
          case 'moveSpeedPercent':
            bonuses.moveSpeedPercent += mod.value;
            break;
          case 'poiseDamagePercent':
            bonuses.poiseDamagePercent += mod.value;
            break;
          case 'skillDamagePercent':
            bonuses.skillDamagePercent += mod.value;
            break;
          case 'armorPenPercent':
            bonuses.armorPenPercent += mod.value;
            break;
          case 'lightStaminaDiscount':
            bonuses.lightStaminaDiscount += mod.value;
            break;
          case 'lightRecoveryReduce':
            bonuses.lightRecoveryReduce += mod.value;
            break;
          case 'blockMitigationBonus':
            bonuses.blockMitigationBonus += mod.value;
            break;
          case 'parryWindowBonusMs':
            bonuses.parryWindowBonusMs += mod.value;
            break;
          case 'parryStaminaRecover':
            bonuses.parryStaminaRecover += mod.value;
            break;
          case 'parrySpBonus':
            bonuses.parrySpBonus += mod.value;
            break;
          case 'exposeMultBonus':
            bonuses.exposeMultBonus += mod.value;
            break;
          case 'exposeDurationBonusMs':
            bonuses.exposeDurationBonusMs += mod.value;
            break;
          case 'lowHpDamageBonus':
            bonuses.lowHpDamageBonus += mod.value;
            break;
          case 'lowHpCritRateBonus':
            bonuses.lowHpCritRateBonus += mod.value;
            break;
          case 'lowHpMoveSpeedBonus':
            bonuses.lowHpMoveSpeedBonus += mod.value;
            break;
          case 'bleedOnCrit':
            if (mod.value > 0) bonuses.bleedOnCrit = true;
            break;
          case 'hemorrhageBurstMult':
            bonuses.hemorrhageBurstMult = Math.max(bonuses.hemorrhageBurstMult, mod.value);
            break;
          case 'multiEnemyDefBonus':
            bonuses.multiEnemyDefBonus += mod.value;
            break;
          case 'multiEnemyDamageBonus':
            bonuses.multiEnemyDamageBonus += mod.value;
            break;
          case 'evasiveFocusSpGain':
            bonuses.evasiveFocusSpGain += mod.value;
            break;
          case 'evasiveFocusAtkBonus':
            bonuses.evasiveFocusAtkBonus += mod.value;
            break;
          case 'staggerStaminaRecover':
            bonuses.staggerStaminaRecover += mod.value;
            break;
          case 'staggerCooldownReduceMs':
            bonuses.staggerCooldownReduceMs += mod.value;
            break;
          case 'lastAttackerDamageBonus':
            bonuses.lastAttackerDamageBonus += mod.value;
            break;
          case 'skillConnectEnabled':
            if (mod.value > 0) bonuses.skillConnectEnabled = true;
            break;
          case 'ironWillEnabled':
            if (mod.value > 0) bonuses.ironWillEnabled = true;
            break;
          case 'dualBladesEnabled':
            if (mod.value > 0) bonuses.dualBladesEnabled = true;
            break;
          default:
            break;
        }
      }
    }

    return bonuses;
  }
}
