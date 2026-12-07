import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { ItemDefinition } from '../src/types/entities.ts';
import {
  buildItemsMap,
  buyItem,
  computeEquipmentBonuses,
  consumeItem,
  createInitialEconomyState,
  equipItem,
  getUpgradeCost,
  sellItem,
  upgradeEquipment,
} from '../src/game/systems/EconomySystem.ts';
import { BestiaryStore, getKnowledgeLevel } from '../src/game/systems/BestiaryStore.ts';
import { SaveManager, type StorageLike } from '../src/game/systems/SaveManager.ts';

const itemsJsonPath = path.resolve(process.cwd(), 'src/data/items.json');
const itemsData = JSON.parse(fs.readFileSync(itemsJsonPath, 'utf-8')) as { items: ItemDefinition[] };
const itemsMap = buildItemsMap(itemsData.items);

class MockStorage implements StorageLike {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

describe('Phase 4 — EconomySystem', () => {
  it('computes base equipment bonuses and +15% ceil refinement scaling up to +5', () => {
    const initial = createInitialEconomyState();
    // Initial equipped: novice-iron-sword (+12 ATK), leather-tunic (+8 DEF)
    const baseBonuses = computeEquipmentBonuses(initial, itemsMap);
    assert.equal(baseBonuses.atkBonus, 12);
    assert.equal(baseBonuses.defBonus, 8);

    // Refine sword to +1: 12 + ceil(12 * 0.15 * 1) = 12 + ceil(1.8) = 14
    const withRef1 = {
      ...initial,
      refinements: { 'equip-novice-iron-sword': 1, 'equip-leather-tunic': 5 },
    };
    // Tunic at +5: 8 + ceil(8 * 0.15 * 5) = 8 + ceil(6) = 14
    const refBonuses = computeEquipmentBonuses(withRef1, itemsMap);
    assert.equal(refBonuses.atkBonus, 14);
    assert.equal(refBonuses.defBonus, 14);
  });

  it('buys, equips, upgrades, sells for 50% valueCol, and consumes crystals', () => {
    let state = {
      ...createInitialEconomyState(),
      col: 2000,
      inventory: {
        ...createInitialEconomyState().inventory,
        'mat-iron-ingot': 10,
        'mat-cobalt-shard': 10,
      },
    };

    const buyRes = buyItem(state, 'equip-valbanna-rapier', 1, itemsMap);
    assert.equal(buyRes.success, true);
    state = buyRes.state;
    assert.equal(state.col, 2000 - 320);

    const equipRes = equipItem(state, 'equip-valbanna-rapier', itemsMap);
    assert.equal(equipRes.success, true);
    state = equipRes.state;
    assert.equal(state.equipped.weapon, 'equip-valbanna-rapier');

    // Now novice sword is unequipped and can be sold for 50% (60 Col)
    const sellRes = sellItem(state, 'equip-novice-iron-sword', 1, itemsMap);
    assert.equal(sellRes.success, true);
    assert.equal(sellRes.deltaCol, 60);
    state = sellRes.state;

    // Upgrade rapier from +0 to +5
    for (let lvl = 0; lvl < 5; lvl++) {
      const cost = getUpgradeCost(itemsMap.get('equip-valbanna-rapier')!, lvl);
      assert.ok(cost !== null);
      const upg = upgradeEquipment(state, 'equip-valbanna-rapier', itemsMap);
      assert.equal(upg.success, true);
      assert.equal(upg.newLevel, lvl + 1);
      state = upg.state;
    }

    // Cannot upgrade beyond +5
    assert.equal(getUpgradeCost(itemsMap.get('equip-valbanna-rapier')!, 5), null);
    const overUpg = upgradeEquipment(state, 'equip-valbanna-rapier', itemsMap);
    assert.equal(overUpg.success, false);

    // Consume healing crystal
    const beforeHeal = state.inventory['item-healing-crystal'] ?? 0;
    const cons = consumeItem(state, 'item-healing-crystal');
    assert.equal(cons.success, true);
    assert.equal(cons.state.inventory['item-healing-crystal'], beforeHeal - 1);
  });

  it('enforces EconomySystem edge cases (insufficient Col/materials, equipped sell lock, key items, consume to zero)', () => {
    let state = createInitialEconomyState();

    // Insufficient Col to buy expensive weapon
    const poorBuy = buyItem(state, 'equip-valbanna-rapier', 1, itemsMap);
    assert.equal(poorBuy.success, false);
    assert.equal(poorBuy.state.col, state.col);

    // Invalid qty and unknown item
    assert.equal(buyItem(state, 'item-healing-crystal', 0, itemsMap).success, false);
    assert.equal(buyItem(state, 'non-existent-id', 1, itemsMap).success, false);

    // Cannot sell the only copy of an equipped item
    const sellEquipped = sellItem(state, 'equip-novice-iron-sword', 1, itemsMap);
    assert.equal(sellEquipped.success, false);

    // Can sell a duplicate copy when owning 2 of an equipped item
    state = {
      ...state,
      inventory: { ...state.inventory, 'equip-novice-iron-sword': 2 },
    };
    const sellDup = sellItem(state, 'equip-novice-iron-sword', 1, itemsMap);
    assert.equal(sellDup.success, true);
    assert.equal(sellDup.deltaCol, Math.floor(itemsMap.get('equip-novice-iron-sword')!.valueCol * 0.5));
    assert.equal(sellDup.state.inventory['equip-novice-iron-sword'], 1);

    // Cannot equip consumable or unowned equipment
    assert.equal(equipItem(state, 'item-healing-crystal', itemsMap).success, false);
    assert.equal(equipItem(state, 'equip-valbanna-rapier', itemsMap).success, false);

    // Upgrade fails when lacking Col or materials
    const noMatState = {
      ...state,
      col: 5000,
      inventory: { 'equip-novice-iron-sword': 1 },
    };
    assert.equal(upgradeEquipment(noMatState, 'equip-novice-iron-sword', itemsMap).success, false);

    const noColState = {
      ...state,
      col: 0,
      inventory: { 'equip-novice-iron-sword': 1, 'mat-iron-ingot': 5 },
    };
    assert.equal(upgradeEquipment(noColState, 'equip-novice-iron-sword', itemsMap).success, false);

    // Upgrade material tier check: +1..+3 iron, +4..+5 cobalt
    const sword = itemsMap.get('equip-novice-iron-sword')!;
    assert.equal(getUpgradeCost(sword, 0)?.materialId, 'mat-iron-ingot');
    assert.equal(getUpgradeCost(sword, 2)?.materialId, 'mat-iron-ingot');
    assert.equal(getUpgradeCost(sword, 3)?.materialId, 'mat-cobalt-shard');
    assert.equal(getUpgradeCost(sword, 4)?.materialId, 'mat-cobalt-shard');
    assert.equal(getUpgradeCost(sword, 5), null);

    // Consume down to zero removes entry and subsequent consume fails
    let singleCrystal = { ...state, inventory: { 'item-healing-crystal': 1 } };
    const c1 = consumeItem(singleCrystal, 'item-healing-crystal');
    assert.equal(c1.success, true);
    assert.equal(c1.state.inventory['item-healing-crystal'], undefined);
    const c2 = consumeItem(c1.state, 'item-healing-crystal');
    assert.equal(c2.success, false);
  });
});

describe('Phase 4 — BestiaryStore', () => {
  it('unlocks knowledge tiers at 0, 1+, and 3+ kills', () => {
    const store = new BestiaryStore();
    assert.equal(getKnowledgeLevel(0), 0);
    assert.equal(getKnowledgeLevel(1), 1);
    assert.equal(getKnowledgeLevel(2), 1);
    assert.equal(getKnowledgeLevel(3), 2);
    assert.equal(getKnowledgeLevel(10), 2);

    const v0 = store.getEntryView('kobold-scout');
    assert.ok(v0);
    assert.equal(v0.knowledgeLevel, 0);
    assert.equal(v0.knowledgeLabel, 'Desconhecido');
    assert.equal(v0.name, '??? (Desconhecido)');
    assert.equal(v0.maxHp, undefined);
    assert.equal(v0.telegraphMs, undefined);
    assert.equal(v0.lore, undefined);
    assert.equal(v0.weaknesses, undefined);

    store.recordKill('kobold-scout', 1);
    const v1 = store.getEntryView('kobold-scout');
    assert.ok(v1);
    assert.equal(v1.knowledgeLevel, 1);
    assert.equal(v1.knowledgeLabel, 'Atributos & Telegraph');
    assert.ok(typeof v1.maxHp === 'number');
    assert.ok(typeof v1.telegraphMs === 'number');
    assert.ok(typeof v1.telegraphNotes === 'string' && v1.telegraphNotes.length > 0);
    assert.equal(v1.lore, undefined);
    assert.equal(v1.weaknesses, undefined);

    store.recordKill('kobold-scout', 2);
    const v2 = store.getEntryView('kobold-scout');
    assert.ok(v2);
    assert.equal(v2.kills, 3);
    assert.equal(v2.knowledgeLevel, 2);
    assert.equal(v2.knowledgeLabel, 'Lore Completa & Fraquezas');
    assert.ok(typeof v2.lore === 'string' && v2.lore.length > 0);
    assert.ok(Array.isArray(v2.weaknesses) && v2.weaknesses.length > 0);
    assert.ok(Array.isArray(v2.drops) && v2.drops.length > 0);
  });

  it('sanitizes loaded kills, lists all entries, and resets cleanly', () => {
    const store = new BestiaryStore();
    store.loadKills({
      'kobold-scout': 3.9,
      'ruin-stalker': -2,
      'boss-cobalt-kobold-lord': 1,
    });
    assert.equal(store.getKills('kobold-scout'), 3);
    assert.equal(store.getKills('ruin-stalker'), 0);
    assert.equal(store.getKills('boss-cobalt-kobold-lord'), 1);

    const all = store.getAllEntries();
    assert.ok(all.length >= 5);

    store.reset();
    assert.equal(store.getKills('kobold-scout'), 0);
    assert.equal(store.getEntryView('unknown-enemy'), null);
  });
});

describe('Phase 4 — SaveManager', () => {
  it('manages 3 independent slots, locks Aincrad Hardcore death, and validates JSON import/export', () => {
    const storage = new MockStorage();
    const mgr = new SaveManager(storage);

    const s1 = mgr.loadOrCreateSlot('slot-1', 'aincrad_hardcore');
    assert.equal(s1.deathMode, 'aincrad_hardcore');
    assert.equal(s1.isDead, false);

    const s2 = mgr.loadOrCreateSlot('slot-2', 'lethal_standard');
    assert.equal(s2.deathMode, 'lethal_standard');

    // Mutate slot-2 and verify slot-1 and slot-3 stay independent
    mgr.saveSlot('slot-2', { ...s2, col: 999, currentFloor: 2, bestiaryKills: { 'kobold-scout': 4 } });
    assert.equal(mgr.loadSlot('slot-1')?.col, s1.col);
    assert.equal(mgr.loadSlot('slot-3'), null);

    // Hardcore death locks slot-1 and persists to storage
    const dead1 = mgr.markHardcoreDeath('slot-1');
    assert.ok(dead1);
    assert.equal(dead1.isDead, true);
    assert.equal(mgr.loadSlot('slot-1')?.isDead, true);

    // Lethal standard does NOT lock slot-2
    const stillAlive2 = mgr.markHardcoreDeath('slot-2');
    assert.ok(stillAlive2);
    assert.equal(stillAlive2.isDead, false);
    assert.equal(mgr.loadSlot('slot-2')?.isDead, false);

    // Non-existent slot returns null
    assert.equal(mgr.markHardcoreDeath('slot-3'), null);

    // Export slot-2 and import into slot-3 preserving payload while rebinding slotId
    const json = mgr.exportSlotToJson('slot-2');
    const imp = mgr.importSlotFromJson('slot-3', json);
    assert.equal(imp.success, true);
    assert.equal(imp.data?.slotId, 'slot-3');
    assert.equal(imp.data?.col, 999);
    assert.equal(imp.data?.bestiaryKills['kobold-scout'], 4);

    // List all 3 slots
    const listed = mgr.listSlots();
    assert.equal(listed.length, 3);
    assert.ok(listed.every((entry) => entry.data !== null));

    // Active slot tracking
    assert.equal(mgr.getActiveSlotId(), 'slot-1');
    mgr.setActiveSlotId('slot-3');
    assert.equal(mgr.getActiveSlotId(), 'slot-3');

    // Reject invalid JSON / invalid schema without clobbering existing slot-3
    assert.equal(mgr.importSlotFromJson('slot-3', '{bad json').success, false);
    assert.equal(mgr.importSlotFromJson('slot-3', 'null').success, false);
    assert.equal(mgr.importSlotFromJson('slot-3', JSON.stringify({ col: -5 })).success, false);
    assert.equal(
      mgr.importSlotFromJson('slot-3', JSON.stringify({ ...imp.data, deathMode: 'invalid_mode' })).success,
      false
    );
    assert.equal(mgr.loadSlot('slot-3')?.col, 999);

    // Delete slot-3 removes only slot-3
    mgr.deleteSlot('slot-3');
    assert.equal(mgr.loadSlot('slot-3'), null);
    assert.equal(mgr.loadSlot('slot-2')?.col, 999);
  });
});

