import type { EquippedSlots, ItemDefinition } from '../../types/entities';

export const MAX_REFINEMENT_LEVEL = 5;
export const REFINEMENT_BONUS_PER_LEVEL = 0.15;
export const SELL_PRICE_RATIO = 0.5;

export interface EconomyState {
  col: number;
  inventory: Record<string, number>;
  equipped: EquippedSlots;
  refinements: Record<string, number>;
}

export interface EquipmentBonuses {
  atkBonus: number;
  defBonus: number;
}

export interface UpgradeCost {
  col: number;
  materialId: string;
  materialQty: number;
}

export interface EconomyActionResult {
  success: boolean;
  state: EconomyState;
  reason?: string;
  deltaCol?: number;
  newLevel?: number;
}

export type ItemsLookup = ReadonlyMap<string, ItemDefinition> | Readonly<Record<string, ItemDefinition>>;

function lookupItem(itemsMap: ItemsLookup, itemId: string): ItemDefinition | undefined {
  if (itemsMap instanceof Map) {
    return itemsMap.get(itemId);
  }
  return (itemsMap as Readonly<Record<string, ItemDefinition>>)[itemId];
}

export function buildItemsMap(items: readonly ItemDefinition[]): Map<string, ItemDefinition> {
  const map = new Map<string, ItemDefinition>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return map;
}

export function cloneEconomyState(state: EconomyState): EconomyState {
  const equipped: EquippedSlots = {};
  if (state.equipped.weapon) equipped.weapon = state.equipped.weapon;
  if (state.equipped.armor) equipped.armor = state.equipped.armor;
  if (state.equipped.accessory) equipped.accessory = state.equipped.accessory;

  return {
    col: Math.max(0, Math.floor(state.col)),
    inventory: { ...state.inventory },
    equipped,
    refinements: { ...state.refinements },
  };
}

export function createInitialEconomyState(): EconomyState {
  return {
    col: 240,
    inventory: {
      'equip-novice-iron-sword': 1,
      'equip-leather-tunic': 1,
      'item-healing-crystal': 3,
      'item-antidote-crystal': 2,
      'item-teleport-crystal': 2,
      'mat-iron-ingot': 2,
    },
    equipped: {
      weapon: 'equip-novice-iron-sword',
      armor: 'equip-leather-tunic',
    },
    refinements: {},
  };
}

export function clampRefinementLevel(level: number | undefined): number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(MAX_REFINEMENT_LEVEL, Math.floor(level)));
}

/**
 * Calcula o bônus efetivo de um único item considerando seu nível de refino (+0..+5).
 * Cada nível de refino adiciona +15% arredondado para cima sobre o bônus base do item.
 */
export function computeItemEffectiveBonuses(
  item: ItemDefinition,
  refinementLevel: number
): EquipmentBonuses {
  const lvl = clampRefinementLevel(refinementLevel);
  const baseAtk = item.atkBonus ?? 0;
  const baseDef = item.defBonus ?? 0;

  const atkBonus =
    baseAtk > 0 ? baseAtk + Math.ceil(baseAtk * REFINEMENT_BONUS_PER_LEVEL * lvl) : 0;
  const defBonus =
    baseDef > 0 ? baseDef + Math.ceil(baseDef * REFINEMENT_BONUS_PER_LEVEL * lvl) : 0;

  return { atkBonus, defBonus };
}

/**
 * Soma os bônus de ATK e DEF de todos os equipamentos atualmente equipados.
 */
export function computeEquipmentBonuses(
  state: EconomyState,
  itemsMap: ItemsLookup
): EquipmentBonuses {
  let atkBonus = 0;
  let defBonus = 0;

  const slotIds = [state.equipped.weapon, state.equipped.armor, state.equipped.accessory];
  for (const itemId of slotIds) {
    if (!itemId) continue;
    const item = lookupItem(itemsMap, itemId);
    if (!item) continue;
    const refLevel = clampRefinementLevel(state.refinements[itemId]);
    const eff = computeItemEffectiveBonuses(item, refLevel);
    atkBonus += eff.atkBonus;
    defBonus += eff.defBonus;
  }

  return { atkBonus, defBonus };
}

export function isEquippableCategory(category: ItemDefinition['category']): boolean {
  return category === 'weapon' || category === 'armor' || category === 'accessory';
}

/**
 * Retorna o custo em Col e materiais para refinar um equipamento do nível atual para +1.
 * Retorna null se o item não for equipável ou já estiver no nível máximo (+5).
 */
export function getUpgradeCost(item: ItemDefinition, currentLevel: number): UpgradeCost | null {
  if (!isEquippableCategory(item.category)) {
    return null;
  }
  const lvl = clampRefinementLevel(currentLevel);
  if (lvl >= MAX_REFINEMENT_LEVEL) {
    return null;
  }

  const usesCobalt = lvl >= 3;
  const materialId = usesCobalt ? 'mat-cobalt-shard' : 'mat-iron-ingot';
  const materialQty = usesCobalt ? lvl - 1 : lvl + 1; // +1: 1 iron, +2: 2 iron, +3: 3 iron, +4: 2 cobalt, +5: 3 cobalt
  const col = Math.max(50, Math.round(item.valueCol * (0.35 + lvl * 0.25)));

  return {
    col,
    materialId,
    materialQty,
  };
}

export function getSellUnitPrice(item: ItemDefinition): number {
  if (item.category === 'key' || item.valueCol <= 0) return 0;
  return Math.floor(item.valueCol * SELL_PRICE_RATIO);
}

export function isItemEquipped(state: EconomyState, itemId: string): boolean {
  return (
    state.equipped.weapon === itemId ||
    state.equipped.armor === itemId ||
    state.equipped.accessory === itemId
  );
}

export function buyItem(
  state: EconomyState,
  itemId: string,
  qty: number,
  itemsMap: ItemsLookup
): EconomyActionResult {
  const safeQty = Math.floor(qty);
  if (safeQty <= 0) {
    return { success: false, state: cloneEconomyState(state), reason: 'Quantidade inválida.' };
  }

  const item = lookupItem(itemsMap, itemId);
  if (!item) {
    return { success: false, state: cloneEconomyState(state), reason: 'Item não encontrado.' };
  }
  if (item.category === 'key' || item.valueCol <= 0) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Este item não pode ser comprado.',
    };
  }

  const totalCost = item.valueCol * safeQty;
  if (state.col < totalCost) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: `Col insuficiente (${state.col}/${totalCost} Col).`,
    };
  }

  const next = cloneEconomyState(state);
  next.col -= totalCost;
  next.inventory[itemId] = (next.inventory[itemId] ?? 0) + safeQty;

  return {
    success: true,
    state: next,
    deltaCol: -totalCost,
  };
}

export function sellItem(
  state: EconomyState,
  itemId: string,
  qty: number,
  itemsMap: ItemsLookup
): EconomyActionResult {
  const safeQty = Math.floor(qty);
  if (safeQty <= 0) {
    return { success: false, state: cloneEconomyState(state), reason: 'Quantidade inválida.' };
  }

  const item = lookupItem(itemsMap, itemId);
  if (!item) {
    return { success: false, state: cloneEconomyState(state), reason: 'Item não encontrado.' };
  }
  if (item.category === 'key' || item.valueCol <= 0) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Itens-chave não podem ser vendidos.',
    };
  }

  const owned = state.inventory[itemId] ?? 0;
  if (owned < safeQty) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Quantidade insuficiente no inventário.',
    };
  }

  if (isItemEquipped(state, itemId) && owned - safeQty < 1) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Desequipe ou troque o item antes de vender seu único exemplar.',
    };
  }

  const unitPrice = getSellUnitPrice(item);
  const totalGain = unitPrice * safeQty;
  const next = cloneEconomyState(state);
  next.col += totalGain;
  const remaining = owned - safeQty;
  if (remaining > 0) {
    next.inventory[itemId] = remaining;
  } else {
    delete next.inventory[itemId];
  }

  return {
    success: true,
    state: next,
    deltaCol: totalGain,
  };
}

export function equipItem(
  state: EconomyState,
  itemId: string,
  itemsMap: ItemsLookup
): EconomyActionResult {
  const item = lookupItem(itemsMap, itemId);
  if (!item) {
    return { success: false, state: cloneEconomyState(state), reason: 'Item não encontrado.' };
  }
  if (!isEquippableCategory(item.category)) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Este item não pode ser equipado.',
    };
  }

  const owned = state.inventory[itemId] ?? 0;
  if (owned <= 0) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Você não possui este equipamento.',
    };
  }

  const next = cloneEconomyState(state);
  if (item.category === 'weapon') {
    next.equipped.weapon = itemId;
  } else if (item.category === 'armor') {
    next.equipped.armor = itemId;
  } else if (item.category === 'accessory') {
    next.equipped.accessory = itemId;
  }

  return {
    success: true,
    state: next,
  };
}

export function upgradeEquipment(
  state: EconomyState,
  itemId: string,
  itemsMap: ItemsLookup
): EconomyActionResult {
  const item = lookupItem(itemsMap, itemId);
  if (!item) {
    return { success: false, state: cloneEconomyState(state), reason: 'Equipamento não encontrado.' };
  }
  if (!isEquippableCategory(item.category)) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Apenas armas, armaduras e acessórios podem ser refinados.',
    };
  }
  if ((state.inventory[itemId] ?? 0) <= 0) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Você precisa possuir o item para refiná-lo.',
    };
  }

  const currentLevel = clampRefinementLevel(state.refinements[itemId]);
  const cost = getUpgradeCost(item, currentLevel);
  if (!cost) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Equipamento já está no nível máximo (+5).',
    };
  }

  if (state.col < cost.col) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: `Col insuficiente (${state.col}/${cost.col} Col).`,
    };
  }

  const ownedMat = state.inventory[cost.materialId] ?? 0;
  if (ownedMat < cost.materialQty) {
    const matName = lookupItem(itemsMap, cost.materialId)?.name ?? cost.materialId;
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: `${matName} insuficiente (${ownedMat}/${cost.materialQty}).`,
    };
  }

  const next = cloneEconomyState(state);
  next.col -= cost.col;
  const remainingMat = ownedMat - cost.materialQty;
  if (remainingMat > 0) {
    next.inventory[cost.materialId] = remainingMat;
  } else {
    delete next.inventory[cost.materialId];
  }
  const newLevel = currentLevel + 1;
  next.refinements[itemId] = newLevel;

  return {
    success: true,
    state: next,
    deltaCol: -cost.col,
    newLevel,
  };
}

export function consumeItem(state: EconomyState, itemId: string): EconomyActionResult {
  const owned = state.inventory[itemId] ?? 0;
  if (owned <= 0) {
    return {
      success: false,
      state: cloneEconomyState(state),
      reason: 'Você não possui este cristal no inventário.',
    };
  }

  const next = cloneEconomyState(state);
  const remaining = owned - 1;
  if (remaining > 0) {
    next.inventory[itemId] = remaining;
  } else {
    delete next.inventory[itemId];
  }

  return {
    success: true,
    state: next,
  };
}

export function grantItem(state: EconomyState, itemId: string, qty = 1): EconomyState {
  const safeQty = Math.floor(qty);
  if (safeQty <= 0) return cloneEconomyState(state);
  const next = cloneEconomyState(state);
  next.inventory[itemId] = (next.inventory[itemId] ?? 0) + safeQty;
  return next;
}

export function addCol(state: EconomyState, amount: number): EconomyState {
  const next = cloneEconomyState(state);
  next.col = Math.max(0, Math.floor(next.col + amount));
  return next;
}

export function applyColPenalty(
  state: EconomyState,
  ratio: number
): { state: EconomyState; lostCol: number } {
  const clamped = Math.max(0, Math.min(1, ratio));
  const lostCol = Math.floor(state.col * clamped);
  const next = cloneEconomyState(state);
  next.col = Math.max(0, next.col - lostCol);
  return { state: next, lostCol };
}
