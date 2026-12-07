import itemsJson from '@/data/items.json';
import enemiesJson from '@/data/enemies.json';
import bossesJson from '@/data/bosses.json';
import type { DeathMode } from '@/types/combat';
import type { BossDefinition, EnemyDefinition, ItemDefinition, SaveSlotData } from '@/types/entities';
import { eventBus } from '@/game/events/EventBus';
import { playerBuildStore } from '@/game/systems/PlayerBuildStore';
import { BestiaryStore, type BestiaryEntryView } from '@/game/systems/BestiaryStore';
import {
  addCol,
  applyColPenalty,
  buildItemsMap,
  buyItem,
  cloneEconomyState,
  computeEquipmentBonuses,
  consumeItem,
  equipItem,
  grantItem,
  sellItem,
  upgradeEquipment,
  type EconomyActionResult,
  type EconomyState,
  type EquipmentBonuses,
} from '@/game/systems/EconomySystem';
import {
  SaveManager,
  type ImportSlotResult,
  type SaveSlotId,
} from '@/game/systems/SaveManager';

interface ItemsDataFile {
  schemaVersion: number;
  items: ItemDefinition[];
}

interface EnemiesDataFile {
  schemaVersion: number;
  enemies: EnemyDefinition[];
}

interface BossesDataFile {
  schemaVersion: number;
  bosses: BossDefinition[];
}

export const LETHAL_STANDARD_COL_PENALTY = 0.35;

class GameSession {
  private readonly saveManager: SaveManager;
  private readonly itemsCatalog: readonly ItemDefinition[];
  private readonly itemsMap: Map<string, ItemDefinition>;
  private readonly bestiary: BestiaryStore;

  private activeSlotId: SaveSlotId;
  private saveData: SaveSlotData;
  private economy: EconomyState;
  private syncingBuild = false;

  constructor() {
    this.saveManager = new SaveManager();
    this.itemsCatalog = (itemsJson as ItemsDataFile).items;
    this.itemsMap = buildItemsMap(this.itemsCatalog);

    const enemies = (enemiesJson as EnemiesDataFile).enemies;
    const bosses = (bossesJson as BossesDataFile).bosses;
    this.bestiary = new BestiaryStore(enemies, bosses);

    this.activeSlotId = this.saveManager.getActiveSlotId();
    this.saveData = this.saveManager.loadOrCreateSlot(this.activeSlotId);
    this.economy = this.extractEconomyFromSave(this.saveData);
    this.bestiary.loadKills(this.saveData.bestiaryKills);

    this.syncingBuild = true;
    playerBuildStore.loadFromSave(this.saveData.unlockedSkills, this.saveData.skillPoints, true);
    this.syncingBuild = false;

    // Auto-salva sempre que a árvore de habilidades mudar
    eventBus.on('build:changed', ({ state }) => {
      if (this.syncingBuild) return;
      this.saveData = {
        ...this.saveData,
        unlockedSkills: [...state.unlockedIds],
        skillPoints: state.availablePoints,
      };
      this.persistAndEmit();
    });
  }

  private extractEconomyFromSave(save: SaveSlotData): EconomyState {
    return cloneEconomyState({
      col: save.col,
      inventory: save.inventory,
      equipped: save.equipped,
      refinements: save.refinements,
    });
  }

  private persistAndEmit(): void {
    this.saveData = this.saveManager.saveSlot(this.activeSlotId, {
      ...this.saveData,
      col: this.economy.col,
      inventory: { ...this.economy.inventory },
      equipped: { ...this.economy.equipped },
      refinements: { ...this.economy.refinements },
      bestiaryKills: this.bestiary.getAllKills(),
    });

    eventBus.emit('session:changed', {
      activeSlotId: this.activeSlotId,
      save: this.getActiveSave(),
      equipmentBonuses: this.getEquipmentBonuses(),
    });
  }

  getItemsCatalog(): readonly ItemDefinition[] {
    return this.itemsCatalog;
  }

  getItemsMap(): ReadonlyMap<string, ItemDefinition> {
    return this.itemsMap;
  }

  getItemDef(itemId: string): ItemDefinition | undefined {
    return this.itemsMap.get(itemId);
  }

  getActiveSlotId(): SaveSlotId {
    return this.activeSlotId;
  }

  getActiveSave(): SaveSlotData {
    return {
      ...this.saveData,
      attributes: { ...this.saveData.attributes },
      unlockedSkills: [...this.saveData.unlockedSkills],
      inventory: { ...this.saveData.inventory },
      equipped: { ...this.saveData.equipped },
      refinements: { ...this.saveData.refinements },
      bestiaryKills: { ...this.saveData.bestiaryKills },
      discoveredLoreIds: [...this.saveData.discoveredLoreIds],
      defeatedBossIds: [...this.saveData.defeatedBossIds],
    };
  }

  isActiveSlotDead(): boolean {
    return this.saveData.deathMode === 'aincrad_hardcore' && this.saveData.isDead === true;
  }

  listSlots(): Array<{ slotId: SaveSlotId; data: SaveSlotData | null }> {
    return this.saveManager.listSlots();
  }

  selectSlot(slotId: SaveSlotId): SaveSlotData {
    this.activeSlotId = slotId;
    this.saveManager.setActiveSlotId(slotId);
    this.saveData = this.saveManager.loadOrCreateSlot(slotId);
    this.economy = this.extractEconomyFromSave(this.saveData);
    this.bestiary.loadKills(this.saveData.bestiaryKills);

    this.syncingBuild = true;
    playerBuildStore.loadFromSave(this.saveData.unlockedSkills, this.saveData.skillPoints, false);
    this.syncingBuild = false;

    eventBus.emit('session:changed', {
      activeSlotId: this.activeSlotId,
      save: this.getActiveSave(),
      equipmentBonuses: this.getEquipmentBonuses(),
    });
    return this.getActiveSave();
  }

  setDeathMode(mode: DeathMode): void {
    if (this.saveData.deathMode === mode) return;
    // Se trocar para lethal_standard, não destrava slot morto hardcore automaticamente — apenas atualiza se vivo
    if (this.isActiveSlotDead()) return;
    this.saveData = {
      ...this.saveData,
      deathMode: mode,
    };
    this.persistAndEmit();
  }

  resetActiveSlot(deathMode?: DeathMode): SaveSlotData {
    const mode = deathMode ?? this.saveData.deathMode;
    this.saveData = this.saveManager.resetSlot(this.activeSlotId, mode);
    this.economy = this.extractEconomyFromSave(this.saveData);
    this.bestiary.loadKills(this.saveData.bestiaryKills);

    this.syncingBuild = true;
    playerBuildStore.loadFromSave(this.saveData.unlockedSkills, this.saveData.skillPoints, false);
    this.syncingBuild = false;

    eventBus.emit('session:changed', {
      activeSlotId: this.activeSlotId,
      save: this.getActiveSave(),
      equipmentBonuses: this.getEquipmentBonuses(),
    });
    return this.getActiveSave();
  }

  getEconomyState(): EconomyState {
    return cloneEconomyState(this.economy);
  }

  getEquipmentBonuses(): EquipmentBonuses {
    return computeEquipmentBonuses(this.economy, this.itemsMap);
  }

  getItemQuantity(itemId: string): number {
    return this.economy.inventory[itemId] ?? 0;
  }

  buyItem(itemId: string, qty = 1): EconomyActionResult {
    const res = buyItem(this.economy, itemId, qty, this.itemsMap);
    if (res.success) {
      this.economy = res.state;
      this.persistAndEmit();
    }
    return res;
  }

  sellItem(itemId: string, qty = 1): EconomyActionResult {
    const res = sellItem(this.economy, itemId, qty, this.itemsMap);
    if (res.success) {
      this.economy = res.state;
      this.persistAndEmit();
    }
    return res;
  }

  equipItem(itemId: string): EconomyActionResult {
    const res = equipItem(this.economy, itemId, this.itemsMap);
    if (res.success) {
      this.economy = res.state;
      this.persistAndEmit();
    }
    return res;
  }

  upgradeEquipment(itemId: string): EconomyActionResult {
    const res = upgradeEquipment(this.economy, itemId, this.itemsMap);
    if (res.success) {
      this.economy = res.state;
      this.persistAndEmit();
    }
    return res;
  }

  consumeItem(itemId: string): EconomyActionResult {
    const res = consumeItem(this.economy, itemId);
    if (res.success) {
      this.economy = res.state;
      this.persistAndEmit();
    }
    return res;
  }

  grantReward(reward: { col?: number; items?: Array<{ itemId: string; qty?: number }>; skillPoints?: number }): void {
    let nextEco = cloneEconomyState(this.economy);
    if (reward.col && reward.col > 0) {
      nextEco = addCol(nextEco, reward.col);
    }
    if (reward.items) {
      for (const entry of reward.items) {
        nextEco = grantItem(nextEco, entry.itemId, entry.qty ?? 1);
      }
    }
    this.economy = nextEco;

    if (reward.skillPoints && reward.skillPoints > 0) {
      playerBuildStore.addPoints(reward.skillPoints);
      // addPoints emite build:changed que já salva, mas garantimos persistência da economia também
    }
    this.persistAndEmit();
  }

  recordEnemyKill(
    enemyId: string,
    colReward: number,
    drops?: Array<{ itemId: string; qty?: number }>
  ): { kills: number } {
    const kills = this.bestiary.recordKill(enemyId, 1);
    let nextEco = addCol(this.economy, colReward);
    if (drops) {
      for (const drop of drops) {
        nextEco = grantItem(nextEco, drop.itemId, drop.qty ?? 1);
      }
    }
    this.economy = nextEco;
    this.persistAndEmit();
    return { kills };
  }

  recordBossDefeat(
    bossId: string,
    colReward: number,
    lastAttackBonusItemId: string,
    extraDrops?: Array<{ itemId: string; qty?: number }>
  ): { kills: number; firstClear: boolean } {
    const kills = this.bestiary.recordKill(bossId, 1);
    const firstClear = !this.saveData.defeatedBossIds.includes(bossId);
    if (firstClear) {
      this.saveData = {
        ...this.saveData,
        defeatedBossIds: [...this.saveData.defeatedBossIds, bossId],
      };
    }

    let nextEco = addCol(this.economy, colReward);
    if (lastAttackBonusItemId) {
      nextEco = grantItem(nextEco, lastAttackBonusItemId, 1);
    }
    if (extraDrops) {
      for (const drop of extraDrops) {
        nextEco = grantItem(nextEco, drop.itemId, drop.qty ?? 1);
      }
    }
    this.economy = nextEco;
    this.persistAndEmit();
    return { kills, firstClear };
  }

  discoverLore(loreId: string): boolean {
    if (this.saveData.discoveredLoreIds.includes(loreId)) {
      return false;
    }
    this.saveData = {
      ...this.saveData,
      discoveredLoreIds: [...this.saveData.discoveredLoreIds, loreId],
    };
    this.economy = grantItem(this.economy, 'item-explorer-diary', 1);
    this.persistAndEmit();
    return true;
  }

  handlePlayerDeath(): { isHardcorePermadeath: boolean; lostCol: number } {
    if (this.saveData.deathMode === 'aincrad_hardcore') {
      const locked = this.saveManager.markHardcoreDeath(this.activeSlotId);
      if (locked) {
        this.saveData = locked;
      } else {
        this.saveData = { ...this.saveData, isDead: true };
        this.saveData = this.saveManager.saveSlot(this.activeSlotId, this.saveData);
      }
      eventBus.emit('session:changed', {
        activeSlotId: this.activeSlotId,
        save: this.getActiveSave(),
        equipmentBonuses: this.getEquipmentBonuses(),
      });
      return { isHardcorePermadeath: true, lostCol: 0 };
    }

    const penalty = applyColPenalty(this.economy, LETHAL_STANDARD_COL_PENALTY);
    this.economy = penalty.state;
    this.persistAndEmit();
    return { isHardcorePermadeath: false, lostCol: penalty.lostCol };
  }

  getBestiaryEntries(): BestiaryEntryView[] {
    return this.bestiary.getAllEntries();
  }

  exportSlotToJson(slotId: SaveSlotId = this.activeSlotId): string {
    return this.saveManager.exportSlotToJson(slotId);
  }

  importSlotFromJson(slotId: SaveSlotId, jsonString: string): ImportSlotResult {
    const result = this.saveManager.importSlotFromJson(slotId, jsonString);
    if (result.success && slotId === this.activeSlotId) {
      this.selectSlot(slotId);
    } else if (result.success) {
      eventBus.emit('session:changed', {
        activeSlotId: this.activeSlotId,
        save: this.getActiveSave(),
        equipmentBonuses: this.getEquipmentBonuses(),
      });
    }
    return result;
  }
}

export const gameSession = new GameSession();
