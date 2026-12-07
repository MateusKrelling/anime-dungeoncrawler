import type { DeathMode } from '@/types/combat';
import type { ItemDefinition, ItemRarity } from '@/types/entities';
import { eventBus, type RpgMenuTab } from '@/game/events/EventBus';
import {
  clampRefinementLevel,
  computeItemEffectiveBonuses,
  getSellUnitPrice,
  getUpgradeCost,
  isEquippableCategory,
  isItemEquipped,
  MAX_REFINEMENT_LEVEL,
} from '@/game/systems/EconomySystem';
import { gameSession } from '@/game/systems/GameSession';
import { SAVE_SLOT_IDS, type SaveSlotId } from '@/game/systems/SaveManager';

const RPG_MENU_STYLE_ID = 'aethelgard-rpg-menu-styles';

const RARITY_LABEL: Record<ItemRarity, string> = {
  common: 'COMUM',
  uncommon: 'INCOMUM',
  rare: 'RARO',
  epic: 'ÉPICO',
  legendary: 'LENDÁRIO',
};

const CATEGORY_LABEL: Record<ItemDefinition['category'], string> = {
  weapon: 'ARMA',
  armor: 'ARMADURA',
  accessory: 'ACESSÓRIO',
  consumable: 'CRISTAL',
  material: 'MATERIAL',
  key: 'CHAVE / LORE',
};

const RPG_MENU_CSS = `
.sao-rpg-backdrop {
  position: fixed;
  inset: 0;
  z-index: 42;
  display: none;
  align-items: center;
  justify-content: center;
  background: radial-gradient(circle at 50% 40%, rgba(14, 28, 56, 0.72), rgba(4, 8, 18, 0.9));
  backdrop-filter: blur(7px);
  pointer-events: auto;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  color: #f8fafc;
}

.sao-rpg-backdrop.open {
  display: flex;
  animation: sao-rpg-fade 150ms ease-out;
}

@keyframes sao-rpg-fade {
  from { opacity: 0; transform: scale(0.985); }
  to { opacity: 1; transform: scale(1); }
}

.sao-rpg-shell {
  width: 1080px;
  max-width: 95vw;
  height: 660px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  background: linear-gradient(155deg, rgba(10, 18, 36, 0.96), rgba(15, 23, 42, 0.92));
  border: 1px solid rgba(56, 189, 248, 0.68);
  border-top: 4px solid #38bdf8;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.8), inset 0 0 36px rgba(56, 189, 248, 0.1);
  overflow: hidden;
}

.sao-rpg-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  background: rgba(7, 12, 26, 0.85);
  border-bottom: 1px solid rgba(56, 189, 248, 0.28);
  gap: 14px;
}

.sao-rpg-title-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sao-rpg-kicker {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2.4px;
  color: #38bdf8;
  text-transform: uppercase;
}

.sao-rpg-title {
  font-size: 20px;
  font-weight: 900;
  letter-spacing: 1.5px;
  color: #f8fafc;
}

.sao-rpg-header-stats {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.sao-rpg-pill {
  padding: 5px 12px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(56, 189, 248, 0.42);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.8px;
  color: #e0f2fe;
}

.sao-rpg-pill.gold {
  border-color: rgba(250, 204, 21, 0.65);
  color: #fde047;
}

.sao-rpg-pill.danger {
  border-color: rgba(239, 68, 68, 0.72);
  color: #fca5a5;
  background: rgba(127, 29, 29, 0.35);
}

.sao-rpg-close {
  cursor: pointer;
  padding: 7px 14px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1.2px;
  text-transform: uppercase;
  border: 1px solid rgba(248, 113, 113, 0.7);
  background: rgba(127, 29, 29, 0.36);
  color: #fecaca;
  transition: background 120ms ease, box-shadow 120ms ease;
}

.sao-rpg-close:hover {
  background: rgba(239, 68, 68, 0.48);
  box-shadow: 0 0 14px rgba(239, 68, 68, 0.45);
}

.sao-rpg-tabs {
  display: flex;
  background: rgba(9, 15, 30, 0.9);
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
  padding: 0 14px;
  gap: 6px;
  overflow-x: auto;
}

.sao-rpg-tab {
  cursor: pointer;
  padding: 11px 16px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1.1px;
  text-transform: uppercase;
  color: #94a3b8;
  background: transparent;
  border: none;
  border-bottom: 3px solid transparent;
  transition: color 120ms ease, border-color 120ms ease, background 120ms ease;
  white-space: nowrap;
}

.sao-rpg-tab:hover {
  color: #e0f2fe;
  background: rgba(56, 189, 248, 0.08);
}

.sao-rpg-tab.active {
  color: #38bdf8;
  border-bottom-color: #38bdf8;
  background: rgba(56, 189, 248, 0.14);
}

.sao-rpg-feedback {
  display: none;
  padding: 8px 20px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.6px;
  border-bottom: 1px solid rgba(56, 189, 248, 0.3);
  background: rgba(14, 165, 233, 0.16);
  color: #bae6fd;
}

.sao-rpg-feedback.visible {
  display: block;
}

.sao-rpg-feedback.error {
  background: rgba(127, 29, 29, 0.45);
  border-bottom-color: rgba(239, 68, 68, 0.55);
  color: #fecaca;
}

.sao-rpg-feedback.success {
  background: rgba(20, 83, 45, 0.45);
  border-bottom-color: rgba(74, 222, 128, 0.55);
  color: #bbf7d0;
}

.sao-rpg-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px 22px;
}

.sao-rpg-grid-2 {
  display: grid;
  grid-template-columns: 310px 1fr;
  gap: 18px;
}

@media (max-width: 820px) {
  .sao-rpg-grid-2 {
    grid-template-columns: 1fr;
  }
}

.sao-rpg-panel {
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.25);
  padding: 14px 16px;
}

.sao-rpg-panel-title {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1.6px;
  text-transform: uppercase;
  color: #7dd3fc;
  margin-bottom: 12px;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(56, 189, 248, 0.24);
}

.sao-equip-slot {
  padding: 10px 12px;
  margin-bottom: 10px;
  background: rgba(7, 11, 20, 0.74);
  border: 1px solid rgba(56, 189, 248, 0.35);
  border-left: 3px solid #38bdf8;
}

.sao-equip-slot-lbl {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 1.6px;
  color: #94a3b8;
  text-transform: uppercase;
}

.sao-equip-slot-name {
  font-size: 14px;
  font-weight: 800;
  color: #f8fafc;
  margin-top: 2px;
}

.sao-equip-slot-stat {
  font-size: 12px;
  color: #38bdf8;
  margin-top: 3px;
  font-weight: 700;
}

.sao-item-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.sao-item-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: rgba(7, 11, 20, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-left: 4px solid #64748b;
}

.sao-item-row.rarity-uncommon { border-left-color: #34d399; }
.sao-item-row.rarity-rare { border-left-color: #38bdf8; }
.sao-item-row.rarity-epic { border-left-color: #c084fc; }
.sao-item-row.rarity-legendary { border-left-color: #facc15; }

.sao-item-info {
  flex: 1;
  min-width: 0;
}

.sao-item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.sao-item-name {
  font-size: 14px;
  font-weight: 800;
  color: #f8fafc;
}

.sao-item-tag {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  letter-spacing: 0.8px;
  border-radius: 2px;
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid rgba(56, 189, 248, 0.45);
  color: #bae6fd;
}

.sao-item-tag.equipped {
  background: rgba(250, 204, 21, 0.2);
  border-color: #facc15;
  color: #fef08a;
}

.sao-item-desc {
  font-size: 12px;
  color: #94a3b8;
  margin-top: 3px;
  line-height: 1.4;
}

.sao-item-stats {
  font-size: 12px;
  font-weight: 700;
  color: #7dd3fc;
  margin-top: 3px;
}

.sao-item-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.sao-mini-btn {
  cursor: pointer;
  padding: 6px 11px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.8px;
  text-transform: uppercase;
  border: 1px solid rgba(56, 189, 248, 0.72);
  background: rgba(14, 165, 233, 0.22);
  color: #f8fafc;
  transition: background 110ms ease, transform 90ms ease;
}

.sao-mini-btn:hover:not(:disabled) {
  background: rgba(56, 189, 248, 0.4);
  transform: translateY(-1px);
}

.sao-mini-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.sao-mini-btn.gold {
  border-color: rgba(250, 204, 21, 0.78);
  background: rgba(202, 138, 4, 0.26);
  color: #fef08a;
}

.sao-mini-btn.gold:hover:not(:disabled) {
  background: rgba(250, 204, 21, 0.42);
}

.sao-mini-btn.danger {
  border-color: rgba(248, 113, 113, 0.78);
  background: rgba(153, 27, 27, 0.35);
  color: #fecaca;
}

.sao-mini-btn.danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.48);
}

.sao-bestiary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 14px;
}

.sao-bestiary-card {
  background: rgba(7, 11, 20, 0.78);
  border: 1px solid rgba(56, 189, 248, 0.35);
  border-top: 3px solid #38bdf8;
  padding: 13px 15px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.sao-bestiary-card.tier-elite {
  border-top-color: #facc15;
}

.sao-bestiary-card.tier-boss {
  border-top-color: #ef4444;
  border-color: rgba(239, 68, 68, 0.5);
}

.sao-bestiary-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.sao-bestiary-name {
  font-size: 16px;
  font-weight: 800;
  color: #f8fafc;
}

.sao-bestiary-sub {
  font-size: 11px;
  color: #94a3b8;
}

.sao-bestiary-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  padding: 7px;
  background: rgba(15, 23, 42, 0.75);
  border: 1px solid rgba(148, 163, 184, 0.2);
  font-size: 11px;
  text-align: center;
}

.sao-bestiary-stats b {
  display: block;
  font-size: 13px;
  color: #38bdf8;
}

.sao-save-slots {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
  margin-bottom: 18px;
}

@media (max-width: 820px) {
  .sao-save-slots {
    grid-template-columns: 1fr;
  }
}

.sao-slot-card {
  background: rgba(7, 11, 20, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-top: 3px solid #64748b;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sao-slot-card.active {
  border-color: rgba(56, 189, 248, 0.8);
  border-top-color: #38bdf8;
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.18);
}

.sao-slot-card.dead {
  border-color: rgba(239, 68, 68, 0.8);
  border-top-color: #ef4444;
  background: rgba(45, 10, 14, 0.82);
}

.sao-json-box {
  width: 100%;
  min-height: 120px;
  background: rgba(5, 9, 18, 0.92);
  border: 1px solid rgba(56, 189, 248, 0.4);
  color: #bae6fd;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  padding: 10px;
  box-sizing: border-box;
  resize: vertical;
}
`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class RpgMenuOverlay {
  private backdrop: HTMLDivElement | null = null;
  private bodyEl: HTMLDivElement | null = null;
  private statsEl: HTMLDivElement | null = null;
  private feedbackEl: HTMLDivElement | null = null;
  private tabsEl: HTMLDivElement | null = null;
  private openState = false;
  private activeTab: RpgMenuTab = 'inventory';
  private unsubSession: (() => void) | null = null;
  private unsubToggle: (() => void) | null = null;
  private keydownHandler: ((ev: KeyboardEvent) => void) | null = null;
  private jsonDraft = '';

  ensureMounted(): void {
    this.ensureStyles();
    if (this.backdrop && document.body.contains(this.backdrop)) {
      return;
    }

    const root = document.getElementById('hud-root');
    if (!root) return;

    const existing = root.querySelector('.sao-rpg-backdrop');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.className = 'sao-rpg-backdrop';
    backdrop.innerHTML = `
      <div class="sao-rpg-shell">
        <div class="sao-rpg-header">
          <div class="sao-rpg-title-block">
            <div class="sao-rpg-kicker">SISTEMA DE MENU • AINCRAD OFFLINE</div>
            <div class="sao-rpg-title">EQUIPAMENTOS, FORJA, LOJA & SAVE</div>
          </div>
          <div class="sao-rpg-header-stats" data-role="rpg-stats"></div>
          <button type="button" class="sao-rpg-close" data-action="close-rpg">FECHAR [I / ESC]</button>
        </div>
        <div class="sao-rpg-tabs" data-role="rpg-tabs">
          <button type="button" class="sao-rpg-tab" data-tab="inventory">Inventário & Equipamento</button>
          <button type="button" class="sao-rpg-tab" data-tab="forge">Forja (Garrick)</button>
          <button type="button" class="sao-rpg-tab" data-tab="shop">Loja (Sera)</button>
          <button type="button" class="sao-rpg-tab" data-tab="bestiary">Bestiário</button>
          <button type="button" class="sao-rpg-tab" data-tab="save">Save Offline</button>
        </div>
        <div class="sao-rpg-feedback" data-role="rpg-feedback"></div>
        <div class="sao-rpg-body" data-role="rpg-body"></div>
      </div>
    `;

    root.appendChild(backdrop);
    this.backdrop = backdrop;
    this.bodyEl = backdrop.querySelector('[data-role="rpg-body"]');
    this.statsEl = backdrop.querySelector('[data-role="rpg-stats"]');
    this.feedbackEl = backdrop.querySelector('[data-role="rpg-feedback"]');
    this.tabsEl = backdrop.querySelector('[data-role="rpg-tabs"]');

    backdrop.querySelector('[data-action="close-rpg"]')?.addEventListener('click', () => this.close());
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) this.close();
    });

    this.tabsEl?.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('[data-tab]');
      const tab = btn?.dataset.tab as RpgMenuTab | undefined;
      if (tab) {
        this.activeTab = tab;
        this.clearFeedback();
        this.render();
      }
    });

    this.bodyEl?.addEventListener('click', (ev) => this.handleBodyClick(ev));

    if (!this.keydownHandler) {
      this.keydownHandler = (ev: KeyboardEvent) => {
        if (!this.openState) return;
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'textarea' || activeTag === 'input') {
          if (ev.code === 'Escape') {
            ev.preventDefault();
            this.close();
          }
          return;
        }
        if (ev.code === 'Escape' || ev.code === 'KeyI') {
          ev.preventDefault();
          ev.stopPropagation();
          this.close();
        }
      };
      window.addEventListener('keydown', this.keydownHandler, true);
    }

    if (!this.unsubSession) {
      this.unsubSession = eventBus.on('session:changed', () => {
        if (this.openState) {
          this.render();
        }
      });
    }

    if (!this.unsubToggle) {
      this.unsubToggle = eventBus.on('ui:toggle-rpg-menu', ({ open, tab }) => {
        if (open === true) {
          this.open(tab);
        } else if (open === false) {
          this.close();
        } else {
          this.toggle(tab);
        }
      });
    }
  }

  open(tab?: RpgMenuTab): void {
    this.ensureMounted();
    if (!this.backdrop) return;
    if (tab) {
      this.activeTab = tab;
    }
    this.openState = true;
    this.clearFeedback();
    this.backdrop.classList.add('open');
    this.render();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.backdrop?.classList.remove('open');
  }

  toggle(tab?: RpgMenuTab): void {
    if (this.openState && (!tab || tab === this.activeTab)) {
      this.close();
    } else {
      this.open(tab);
    }
  }

  isOpen(): boolean {
    return this.openState;
  }

  private showFeedback(message: string, kind: 'info' | 'success' | 'error' = 'info'): void {
    if (!this.feedbackEl) return;
    this.feedbackEl.textContent = message;
    this.feedbackEl.className = `sao-rpg-feedback visible ${kind}`;
  }

  private clearFeedback(): void {
    if (!this.feedbackEl) return;
    this.feedbackEl.textContent = '';
    this.feedbackEl.className = 'sao-rpg-feedback';
  }

  private render(): void {
    if (!this.bodyEl || !this.statsEl || !this.tabsEl) return;

    const save = gameSession.getActiveSave();
    const bonuses = gameSession.getEquipmentBonuses();
    const slotNum = save.slotId.replace('slot-', '');
    const modeLabel =
      save.deathMode === 'aincrad_hardcore' ? 'AINCRAD HARDCORE' : 'LETHAL STANDARD';

    this.statsEl.innerHTML = `
      <span class="sao-rpg-pill">SLOT ${slotNum}</span>
      <span class="sao-rpg-pill ${save.deathMode === 'aincrad_hardcore' ? 'danger' : ''}">${modeLabel}${save.isDead ? ' • MORTO' : ''}</span>
      <span class="sao-rpg-pill gold">${save.col} COL</span>
      <span class="sao-rpg-pill">EQUIP: +${bonuses.atkBonus} ATK / +${bonuses.defBonus} DEF</span>
    `;

    const tabButtons = this.tabsEl.querySelectorAll<HTMLButtonElement>('[data-tab]');
    tabButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    });

    switch (this.activeTab) {
      case 'inventory':
        this.bodyEl.innerHTML = this.renderInventoryTab();
        break;
      case 'forge':
        this.bodyEl.innerHTML = this.renderForgeTab();
        break;
      case 'shop':
        this.bodyEl.innerHTML = this.renderShopTab();
        break;
      case 'bestiary':
        this.bodyEl.innerHTML = this.renderBestiaryTab();
        break;
      case 'save':
        this.bodyEl.innerHTML = this.renderSaveTab();
        break;
    }
  }

  private renderInventoryTab(): string {
    const eco = gameSession.getEconomyState();
    const itemsMap = gameSession.getItemsMap();
    const bonuses = gameSession.getEquipmentBonuses();

    const renderSlot = (label: string, itemId?: string): string => {
      if (!itemId) {
        return `
          <div class="sao-equip-slot">
            <div class="sao-equip-slot-lbl">${label}</div>
            <div class="sao-equip-slot-name" style="color:#64748b">Vazio</div>
          </div>
        `;
      }
      const item = itemsMap.get(itemId);
      if (!item) return '';
      const ref = clampRefinementLevel(eco.refinements[itemId]);
      const eff = computeItemEffectiveBonuses(item, ref);
      const statParts: string[] = [];
      if (eff.atkBonus > 0) statParts.push(`+${eff.atkBonus} ATK`);
      if (eff.defBonus > 0) statParts.push(`+${eff.defBonus} DEF`);
      return `
        <div class="sao-equip-slot">
          <div class="sao-equip-slot-lbl">${label}</div>
          <div class="sao-equip-slot-name">${escapeHtml(item.name)}${ref > 0 ? ` <span style="color:#facc15">+${ref}</span>` : ''}</div>
          <div class="sao-equip-slot-stat">${statParts.join(' • ') || 'Sem bônus direto'}</div>
        </div>
      `;
    };

    const ownedEntries = Object.entries(eco.inventory)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ item: itemsMap.get(id), qty }))
      .filter((entry): entry is { item: ItemDefinition; qty: number } => Boolean(entry.item));

    const rowsHtml =
      ownedEntries.length === 0
        ? '<div style="color:#94a3b8;font-size:13px;">Inventário vazio.</div>'
        : ownedEntries
            .map(({ item, qty }) => {
              const ref = clampRefinementLevel(eco.refinements[item.id]);
              const eff = computeItemEffectiveBonuses(item, ref);
              const equipped = isItemEquipped(eco, item.id);
              const sellPrice = getSellUnitPrice(item);
              const statParts: string[] = [];
              if (eff.atkBonus > 0) statParts.push(`+${eff.atkBonus} ATK`);
              if (eff.defBonus > 0) statParts.push(`+${eff.defBonus} DEF`);

              const actionBtns: string[] = [];
              if (isEquippableCategory(item.category)) {
                actionBtns.push(
                  `<button type="button" class="sao-mini-btn" data-action="equip" data-item-id="${item.id}" ${equipped ? 'disabled' : ''}>${equipped ? 'EQUIPADO' : 'EQUIPAR'}</button>`
                );
              }
              if (item.category === 'consumable') {
                actionBtns.push(
                  `<button type="button" class="sao-mini-btn gold" data-action="use-consumable" data-item-id="${item.id}">USAR</button>`
                );
              }
              if (sellPrice > 0) {
                const canSell = !equipped || qty > 1;
                actionBtns.push(
                  `<button type="button" class="sao-mini-btn danger" data-action="sell" data-item-id="${item.id}" ${canSell ? '' : 'disabled'}>VENDER (+${sellPrice} Col)</button>`
                );
              }

              return `
                <div class="sao-item-row rarity-${item.rarity}">
                  <div class="sao-item-info">
                    <div class="sao-item-head">
                      <span class="sao-item-name">${escapeHtml(item.name)}${ref > 0 ? ` <span style="color:#facc15">+${ref}</span>` : ''}</span>
                      <span class="sao-item-tag">x${qty}</span>
                      <span class="sao-item-tag">${CATEGORY_LABEL[item.category]} • ${RARITY_LABEL[item.rarity]}</span>
                      ${equipped ? '<span class="sao-item-tag equipped">EQUIPADO</span>' : ''}
                    </div>
                    ${statParts.length > 0 ? `<div class="sao-item-stats">${statParts.join(' • ')}</div>` : ''}
                    <div class="sao-item-desc">${escapeHtml(item.description)}</div>
                  </div>
                  <div class="sao-item-actions">${actionBtns.join('')}</div>
                </div>
              `;
            })
            .join('');

    return `
      <div class="sao-rpg-grid-2">
        <div class="sao-rpg-panel">
          <div class="sao-rpg-panel-title">EQUIPAMENTO ATIVO</div>
          ${renderSlot('ARMA', eco.equipped.weapon)}
          ${renderSlot('ARMADURA', eco.equipped.armor)}
          ${renderSlot('ACESSÓRIO', eco.equipped.accessory)}
          <div style="margin-top:12px;padding:10px;background:rgba(14,165,233,0.12);border:1px solid rgba(56,189,248,0.4);font-size:12px;">
            <div style="color:#7dd3fc;font-weight:800;margin-bottom:4px;">BÔNUS TOTAL EM COMBATE</div>
            <div>ATAQUE: <b style="color:#facc15">+${bonuses.atkBonus} ATK</b> &nbsp;|&nbsp; DEFESA: <b style="color:#38bdf8">+${bonuses.defBonus} DEF</b></div>
          </div>
        </div>
        <div class="sao-rpg-panel">
          <div class="sao-rpg-panel-title">MOCHILA & CRISTAIS (${ownedEntries.length} TIPOS)</div>
          <div class="sao-item-list">${rowsHtml}</div>
        </div>
      </div>
    `;
  }

  private renderForgeTab(): string {
    const eco = gameSession.getEconomyState();
    const itemsMap = gameSession.getItemsMap();
    const ironQty = eco.inventory['mat-iron-ingot'] ?? 0;
    const cobaltQty = eco.inventory['mat-cobalt-shard'] ?? 0;

    const equippableOwned = Object.entries(eco.inventory)
      .filter(([, qty]) => qty > 0)
      .map(([id]) => itemsMap.get(id))
      .filter((item): item is ItemDefinition => Boolean(item && isEquippableCategory(item.category)));

    const rows =
      equippableOwned.length === 0
        ? '<div style="color:#94a3b8">Nenhum equipamento disponível para forja.</div>'
        : equippableOwned
            .map((item) => {
              const lvl = clampRefinementLevel(eco.refinements[item.id]);
              const curr = computeItemEffectiveBonuses(item, lvl);
              const cost = getUpgradeCost(item, lvl);
              const next = lvl < MAX_REFINEMENT_LEVEL ? computeItemEffectiveBonuses(item, lvl + 1) : null;
              const matDef = cost ? itemsMap.get(cost.materialId) : undefined;
              const ownedMat = cost ? eco.inventory[cost.materialId] ?? 0 : 0;
              const canAfford = Boolean(cost && eco.col >= cost.col && ownedMat >= cost.materialQty);

              const statNow: string[] = [];
              if (curr.atkBonus > 0) statNow.push(`+${curr.atkBonus} ATK`);
              if (curr.defBonus > 0) statNow.push(`+${curr.defBonus} DEF`);

              const statNext: string[] = [];
              if (next) {
                if (next.atkBonus > 0) statNext.push(`+${next.atkBonus} ATK`);
                if (next.defBonus > 0) statNext.push(`+${next.defBonus} DEF`);
              }

              return `
                <div class="sao-item-row rarity-${item.rarity}">
                  <div class="sao-item-info">
                    <div class="sao-item-head">
                      <span class="sao-item-name">${escapeHtml(item.name)} <span style="color:#facc15">+${lvl}</span></span>
                      ${isItemEquipped(eco, item.id) ? '<span class="sao-item-tag equipped">EQUIPADO</span>' : ''}
                    </div>
                    <div class="sao-item-stats">
                      Atual: ${statNow.join(' / ')}
                      ${next ? ` &nbsp;→&nbsp; <span style="color:#4ade80">Próx (+${lvl + 1}): ${statNext.join(' / ')}</span>` : ' &nbsp;•&nbsp; <span style="color:#facc15">REFINO MÁXIMO (+5)</span>'}
                    </div>
                    <div class="sao-item-desc">
                      ${
                        cost
                          ? `Custo: <b style="color:#fde047">${cost.col} Col</b> + <b style="color:#7dd3fc">${cost.materialQty}x ${escapeHtml(matDef?.name ?? cost.materialId)}</b> (Você tem ${ownedMat})`
                          : 'Este equipamento atingiu o limite máximo da Forja de Garrick.'
                      }
                    </div>
                  </div>
                  <div class="sao-item-actions">
                    <button type="button" class="sao-mini-btn gold" data-action="upgrade" data-item-id="${item.id}" ${canAfford ? '' : 'disabled'}>
                      ${cost ? `REFINAR +${lvl + 1}` : 'MÁXIMO'}
                    </button>
                  </div>
                </div>
              `;
            })
            .join('');

    return `
      <div class="sao-rpg-panel" style="margin-bottom:14px;">
        <div class="sao-rpg-panel-title">FORJA DE GARRICK — REFINAMENTO (+15% POR NÍVEL, ATÉ +5)</div>
        <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:#cbd5e1;">
          <span>Seu Col: <b style="color:#fde047">${eco.col} Col</b></span>
          <span>Lingote de Ferro: <b style="color:#7dd3fc">${ironQty}</b></span>
          <span>Fragmento de Cobalto: <b style="color:#c084fc">${cobaltQty}</b></span>
        </div>
      </div>
      <div class="sao-item-list">${rows}</div>
    `;
  }

  private renderShopTab(): string {
    const eco = gameSession.getEconomyState();
    const catalog = gameSession.getItemsCatalog().filter((item) => item.category !== 'key' && item.valueCol > 0 && item.id !== 'equip-coat-of-midnight');

    const rows = catalog
      .map((item) => {
        const owned = eco.inventory[item.id] ?? 0;
        const canAfford = eco.col >= item.valueCol;
        const statParts: string[] = [];
        if (item.atkBonus) statParts.push(`+${item.atkBonus} ATK`);
        if (item.defBonus) statParts.push(`+${item.defBonus} DEF`);
        return `
          <div class="sao-item-row rarity-${item.rarity}">
            <div class="sao-item-info">
              <div class="sao-item-head">
                <span class="sao-item-name">${escapeHtml(item.name)}</span>
                <span class="sao-item-tag">${CATEGORY_LABEL[item.category]}</span>
                <span class="sao-item-tag">Possui: ${owned}</span>
              </div>
              ${statParts.length > 0 ? `<div class="sao-item-stats">${statParts.join(' • ')}</div>` : ''}
              <div class="sao-item-desc">${escapeHtml(item.description)}</div>
            </div>
            <div class="sao-item-actions">
              <button type="button" class="sao-mini-btn gold" data-action="buy" data-item-id="${item.id}" ${canAfford ? '' : 'disabled'}>
                COMPRAR (${item.valueCol} Col)
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="sao-rpg-panel" style="margin-bottom:14px;">
        <div class="sao-rpg-panel-title">LOJA DE CRISTAIS & ARMAMENTOS DE SERA — VILA DE VALBANNA</div>
        <div style="font-size:13px;color:#cbd5e1;">
          Saldo disponível: <b style="color:#fde047">${eco.col} Col</b> &nbsp;•&nbsp; Venda excedentes na aba Inventário por 50% do valor.
        </div>
      </div>
      <div class="sao-item-list">${rows}</div>
    `;
  }

  private renderBestiaryTab(): string {
    const entries = gameSession.getBestiaryEntries();
    const cards = entries
      .map((entry) => {
        const tierLabel =
          entry.tier === 'boss' ? 'CHEFE DE ANDAR' : entry.tier === 'elite' ? 'ELITE' : 'COMUM';
        const statsBlock =
          entry.knowledgeLevel >= 1
            ? `
              <div class="sao-bestiary-stats">
                <div>HP<b>${entry.maxHp ?? '?'}</b></div>
                <div>ATK<b>${entry.atk ?? '?'}</b></div>
                <div>DEF<b>${entry.def ?? '?'}</b></div>
                <div>TELEGRAPH<b>${entry.telegraphMs ?? '?'}ms</b></div>
              </div>
              <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">
                <b style="color:#7dd3fc">Telegraph:</b> ${escapeHtml(entry.telegraphNotes ?? '')}
              </div>
            `
            : `<div style="font-size:12px;color:#64748b;font-style:italic;">Derrote 1 exemplar para revelar Atributos e Telegraph.</div>`;

        const loreBlock =
          entry.knowledgeLevel >= 2
            ? `
              <div style="font-size:12px;color:#e2e8f0;line-height:1.45;border-top:1px solid rgba(148,163,184,0.2);padding-top:6px;">
                <b style="color:#facc15">Lore:</b> ${escapeHtml(entry.lore ?? '')}
              </div>
              <div style="font-size:11px;color:#86efac;">
                <b>Fraquezas:</b> ${escapeHtml((entry.weaknesses ?? []).join(' • '))}
              </div>
              <div style="font-size:11px;color:#fde68a;">
                <b>Recompensas:</b> ${escapeHtml((entry.drops ?? []).join(' • '))}
              </div>
            `
            : entry.knowledgeLevel === 1
              ? `<div style="font-size:11px;color:#94a3b8;font-style:italic;">Abata mais ${Math.max(0, 3 - entry.kills)} para desbloquear Lore Completa & Fraquezas.</div>`
              : '';

        return `
          <div class="sao-bestiary-card tier-${entry.tier}">
            <div class="sao-bestiary-head">
              <div>
                <div class="sao-bestiary-name">${escapeHtml(entry.name)}</div>
                <div class="sao-bestiary-sub">${entry.title ? `${escapeHtml(entry.title)} • ` : ''}Andar ${entry.floor} • ${tierLabel}</div>
              </div>
              <div style="text-align:right;">
                <span class="sao-item-tag">ABATES: ${entry.kills}</span>
                <div style="font-size:10px;color:#7dd3fc;margin-top:3px;">${escapeHtml(entry.knowledgeLabel)}</div>
              </div>
            </div>
            ${statsBlock}
            ${loreBlock}
          </div>
        `;
      })
      .join('');

    return `<div class="sao-bestiary-grid">${cards}</div>`;
  }

  private renderSaveTab(): string {
    const activeSlotId = gameSession.getActiveSlotId();
    const activeSave = gameSession.getActiveSave();
    const slots = gameSession.listSlots();

    const slotsHtml = slots
      .map(({ slotId, data }) => {
        const isActive = slotId === activeSlotId;
        const isDead = data?.deathMode === 'aincrad_hardcore' && data.isDead === true;
        const slotNum = slotId.replace('slot-', '');
        const modeText = data
          ? data.deathMode === 'aincrad_hardcore'
            ? 'AINCRAD HARDCORE'
            : 'LETHAL STANDARD'
          : 'VAZIO';

        return `
          <div class="sao-slot-card ${isActive ? 'active' : ''} ${isDead ? 'dead' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <b style="font-size:15px;color:#f8fafc;">SLOT ${slotNum}</b>
              <span class="sao-item-tag ${isActive ? 'equipped' : ''}">${isDead ? 'PERDIDO (PERMADEATH)' : isActive ? 'ATIVO' : data ? 'SALVO' : 'NOVO'}</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1;">
              ${
                data
                  ? `Modo: <b>${modeText}</b><br>Andar ${data.currentFloor} • ${data.col} Col • ${data.unlockedSkills.length} Skills<br>Chefes: ${data.defeatedBossIds.length}`
                  : 'Nenhum progresso gravado ainda.'
              }
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;">
              <button type="button" class="sao-mini-btn" data-action="select-slot" data-slot-id="${slotId}" ${isActive ? 'disabled' : ''}>
                ${isActive ? 'EM USO' : 'CARREGAR'}
              </button>
              <button type="button" class="sao-mini-btn danger" data-action="reset-slot" data-slot-id="${slotId}">
                RESETAR
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    const exportJson = this.jsonDraft || gameSession.exportSlotToJson(activeSlotId);

    return `
      <div class="sao-save-slots">${slotsHtml}</div>

      <div class="sao-rpg-panel" style="margin-bottom:16px;">
        <div class="sao-rpg-panel-title">MODO DE MORTE DO SLOT ATIVO (${activeSlotId.toUpperCase()})</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="sao-mini-btn ${activeSave.deathMode === 'lethal_standard' ? 'gold' : ''}" data-action="set-death-mode" data-mode="lethal_standard" ${activeSave.isDead ? 'disabled' : ''}>
            LETHAL STANDARD (PENALIDADE 35% COL)
          </button>
          <button type="button" class="sao-mini-btn danger" data-action="set-death-mode" data-mode="aincrad_hardcore" ${activeSave.isDead ? 'disabled' : ''}>
            AINCRAD HARDCORE (PERMADEATH)
          </button>
          <span style="font-size:12px;color:#94a3b8;">
            ${
              activeSave.isDead
                ? 'Este slot foi travado por Permadeath. Resete o slot ou troque para outro.'
                : activeSave.deathMode === 'aincrad_hardcore'
                  ? 'Atenção: morrer em combate trava permanentemente este slot!'
                  : 'Ao morrer, você perde 35% do Col e retorna à Praça da Fonte de Valbanna.'
            }
          </span>
        </div>
      </div>

      <div class="sao-rpg-panel">
        <div class="sao-rpg-panel-title">EXPORTAR / IMPORTAR BACKUP JSON OFFLINE</div>
        <textarea class="sao-json-box" data-role="save-json-textarea">${escapeHtml(exportJson)}</textarea>
        <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap;">
          <button type="button" class="sao-mini-btn" data-action="export-json">ATUALIZAR & COPIAR JSON</button>
          <button type="button" class="sao-mini-btn gold" data-action="import-json">IMPORTAR JSON NO SLOT ATIVO</button>
        </div>
      </div>
    `;
  }

  private handleBodyClick(ev: MouseEvent): void {
    const target = ev.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('[data-action]');
    if (!btn || btn.disabled) return;

    const action = btn.dataset.action;
    const itemId = btn.dataset.itemId;

    if (action === 'equip' && itemId) {
      const res = gameSession.equipItem(itemId);
      if (res.success) {
        const name = gameSession.getItemDef(itemId)?.name ?? itemId;
        this.showFeedback(`${name} equipado! Bônus aplicado imediatamente ao combate.`, 'success');
      } else {
        this.showFeedback(res.reason ?? 'Não foi possível equipar.', 'error');
      }
      return;
    }

    if (action === 'sell' && itemId) {
      const res = gameSession.sellItem(itemId, 1);
      if (res.success) {
        const name = gameSession.getItemDef(itemId)?.name ?? itemId;
        this.showFeedback(`Vendido 1x ${name} por +${res.deltaCol ?? 0} Col.`, 'success');
      } else {
        this.showFeedback(res.reason ?? 'Não foi possível vender.', 'error');
      }
      return;
    }

    if (action === 'buy' && itemId) {
      const res = gameSession.buyItem(itemId, 1);
      if (res.success) {
        const name = gameSession.getItemDef(itemId)?.name ?? itemId;
        this.showFeedback(`Comprado 1x ${name}!`, 'success');
      } else {
        this.showFeedback(res.reason ?? 'Não foi possível comprar.', 'error');
      }
      return;
    }

    if (action === 'upgrade' && itemId) {
      const res = gameSession.upgradeEquipment(itemId);
      if (res.success) {
        const name = gameSession.getItemDef(itemId)?.name ?? itemId;
        this.showFeedback(`Forja bem-sucedida! ${name} refinado para +${res.newLevel ?? 1}.`, 'success');
      } else {
        this.showFeedback(res.reason ?? 'Refinamento falhou.', 'error');
      }
      return;
    }

    if (action === 'use-consumable' && itemId) {
      this.close();
      eventBus.emit('combat:use-consumable', { itemId });
      return;
    }

    if (action === 'select-slot') {
      const slotId = btn.dataset.slotId as SaveSlotId | undefined;
      if (slotId && SAVE_SLOT_IDS.includes(slotId)) {
        this.jsonDraft = '';
        gameSession.selectSlot(slotId);
        this.showFeedback(`Slot ${slotId.replace('slot-', '')} carregado.`, 'success');
      }
      return;
    }

    if (action === 'reset-slot') {
      const slotId = btn.dataset.slotId as SaveSlotId | undefined;
      if (slotId && SAVE_SLOT_IDS.includes(slotId)) {
        this.jsonDraft = '';
        if (slotId !== gameSession.getActiveSlotId()) {
          gameSession.selectSlot(slotId);
        }
        gameSession.resetActiveSlot('lethal_standard');
        this.showFeedback(`Slot ${slotId.replace('slot-', '')} resetado para um novo personagem.`, 'success');
      }
      return;
    }

    if (action === 'set-death-mode') {
      const mode = btn.dataset.mode as DeathMode | undefined;
      if (mode === 'aincrad_hardcore' || mode === 'lethal_standard') {
        gameSession.setDeathMode(mode);
        this.showFeedback(
          mode === 'aincrad_hardcore'
            ? 'Modo Aincrad Hardcore (Permadeath) ativado!'
            : 'Modo Lethal Standard (35% penalidade de Col) ativado.',
          'info'
        );
      }
      return;
    }

    if (action === 'export-json') {
      const json = gameSession.exportSlotToJson();
      this.jsonDraft = json;
      const textarea = this.bodyEl?.querySelector<HTMLTextAreaElement>('[data-role="save-json-textarea"]');
      if (textarea) textarea.value = json;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(json).catch(() => undefined);
      }
      this.showFeedback('Backup JSON atualizado e copiado para a área de transferência.', 'success');
      return;
    }

    if (action === 'import-json') {
      const textarea = this.bodyEl?.querySelector<HTMLTextAreaElement>('[data-role="save-json-textarea"]');
      const raw = textarea?.value ?? '';
      const res = gameSession.importSlotFromJson(gameSession.getActiveSlotId(), raw);
      if (res.success) {
        this.jsonDraft = '';
        this.showFeedback('Save importado e validado com sucesso!', 'success');
      } else {
        this.showFeedback(res.error ?? 'Erro ao importar JSON.', 'error');
      }
    }
  }

  private ensureStyles(): void {
    if (document.getElementById(RPG_MENU_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = RPG_MENU_STYLE_ID;
    style.textContent = RPG_MENU_CSS;
    document.head.appendChild(style);
  }
}

export const rpgMenuOverlay = new RpgMenuOverlay();
