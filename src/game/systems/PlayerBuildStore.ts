import skillsJson from '@/data/skills.json';
import type { SkillTreeData } from '@/types/skills';
import {
  SkillTreeEngine,
  type AggregatedSkillBonuses,
  type SkillBuildState,
  type UnlockResult,
} from '@/game/systems/SkillTreeEngine';
import { eventBus } from '@/game/events/EventBus';

export const DEFAULT_UNLOCKED_SKILLS: readonly string[] = ['weapon-sword-1h', 'skill-slant'];
export const INITIAL_AVAILABLE_SKILL_POINTS = 6;

class PlayerBuildStore {
  private readonly engine: SkillTreeEngine;
  private state: SkillBuildState;
  private bonuses: AggregatedSkillBonuses;

  constructor() {
    this.engine = new SkillTreeEngine(skillsJson as SkillTreeData);
    this.state = {
      unlockedIds: [...DEFAULT_UNLOCKED_SKILLS],
      availablePoints: INITIAL_AVAILABLE_SKILL_POINTS,
      spentPoints: 0,
    };
    this.bonuses = this.engine.computeSkillBonuses(this.state.unlockedIds);
  }

  getEngine(): SkillTreeEngine {
    return this.engine;
  }

  getState(): Readonly<SkillBuildState> {
    return {
      unlockedIds: [...this.state.unlockedIds],
      availablePoints: this.state.availablePoints,
      spentPoints: this.state.spentPoints,
    };
  }

  getBonuses(): AggregatedSkillBonuses {
    return {
      ...this.bonuses,
      unlockedActiveSkillIds: [...this.bonuses.unlockedActiveSkillIds],
    };
  }

  isUnlocked(nodeId: string): boolean {
    return this.state.unlockedIds.includes(nodeId);
  }

  unlock(nodeId: string): UnlockResult {
    const result = this.engine.unlock(nodeId, this.state);
    if (!result.success) {
      return result;
    }

    this.state = result.state;
    this.bonuses = this.engine.computeSkillBonuses(this.state.unlockedIds);
    this.emitBuildChanged();
    return result;
  }

  reset(): SkillBuildState {
    this.state = this.engine.resetBuild(this.state, DEFAULT_UNLOCKED_SKILLS);
    this.bonuses = this.engine.computeSkillBonuses(this.state.unlockedIds);
    this.emitBuildChanged();
    return this.getState();
  }

  addPoints(amount: number): void {
    if (amount <= 0) return;
    this.state = {
      ...this.state,
      availablePoints: this.state.availablePoints + Math.floor(amount),
    };
    this.emitBuildChanged();
  }

  loadFromSave(unlockedIds: readonly string[], availablePoints: number, silent = false): void {
    const validIds = unlockedIds.filter((id) => Boolean(this.engine.getNode(id)));
    const ensured = validIds.length > 0 ? validIds : [...DEFAULT_UNLOCKED_SKILLS];
    let spent = 0;
    for (const id of ensured) {
      if (!DEFAULT_UNLOCKED_SKILLS.includes(id)) {
        spent += this.engine.getNode(id)?.cost ?? 0;
      }
    }
    this.state = {
      unlockedIds: [...ensured],
      availablePoints: Math.max(0, Math.floor(availablePoints)),
      spentPoints: spent,
    };
    this.bonuses = this.engine.computeSkillBonuses(this.state.unlockedIds);
    if (!silent) {
      this.emitBuildChanged();
    }
  }

  private emitBuildChanged(): void {
    eventBus.emit('build:changed', {
      state: this.getState(),
      bonuses: this.getBonuses(),
    });
  }
}

export const playerBuildStore = new PlayerBuildStore();
