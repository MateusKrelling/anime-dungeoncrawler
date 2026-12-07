import type { AggregatedSkillBonuses, SkillBuildState } from '@/game/systems/SkillTreeEngine';

export interface SkillSlotHudState {
  id: string;
  key: string;
  name: string;
  spCost: number;
  cooldownMs: number;
  maxCooldownMs: number;
  auraColor: string;
  canAfford: boolean;
}

export interface CombatHudUpdatePayload {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  sp: number;
  maxSp: number;
  poise: number;
  maxPoise: number;
  comboCount: number;
  enemiesRemaining: number;
  totalEnemies: number;
  isGuardBroken: boolean;
  isPostMotionLock: boolean;
  isBlocking: boolean;
}

export interface CombatOutcomePayload {
  outcome: 'victory' | 'defeat';
  elapsedMs: number;
  parriesLanded: number;
  maxCombo: number;
  enemiesDefeated: number;
}

export interface BuildChangedPayload {
  state: SkillBuildState;
  bonuses: AggregatedSkillBonuses;
}

import type { SaveSlotData } from '@/types/entities';
import type { EquipmentBonuses } from '@/game/systems/EconomySystem';
import type { SaveSlotId } from '@/game/systems/SaveManager';

export type RpgMenuTab = 'inventory' | 'forge' | 'shop' | 'bestiary' | 'save';

export interface SessionChangedPayload {
  activeSlotId: SaveSlotId;
  save: SaveSlotData;
  equipmentBonuses: EquipmentBonuses;
}

export interface GameEventMap {
  'assets:loaded': { count: number };
  'player:stats-changed': { hp: number; maxHp: number; stamina: number; maxStamina: number; sp: number; maxSp: number };
  'boss:entered': { bossId: string; name: string; title: string; totalBars: number };
  'ui:notification': { message: string; tone: 'info' | 'warning' | 'danger' | 'loot' };
  'ui:toggle-skill-tree': { open?: boolean };
  'ui:toggle-rpg-menu': { open?: boolean; tab?: RpgMenuTab };
  'build:changed': BuildChangedPayload;
  'session:changed': SessionChangedPayload;
  'combat:hud-update': CombatHudUpdatePayload;
  'combat:skill-cooldown': { skills: SkillSlotHudState[] };
  'combat:parry-flash': { spGained: number; targetName: string };
  'combat:outcome': CombatOutcomePayload;
  'combat:action-request': { action: 'restart' | 'title' };
  'combat:use-consumable': { itemId: string };
}

type EventHandler<T> = (payload: T) => void;

class TypedEventBus {
  private listeners = new Map<keyof GameEventMap, Set<EventHandler<unknown>>>();

  on<K extends keyof GameEventMap>(event: K, handler: EventHandler<GameEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => this.off(event, handler);
  }

  off<K extends keyof GameEventMap>(event: K, handler: EventHandler<GameEventMap[K]>): void {
    this.listeners.get(event)?.delete(handler as EventHandler<unknown>);
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    this.listeners.get(event)?.forEach((handler) => {
      handler(payload);
    });
  }
}

export const eventBus = new TypedEventBus();
