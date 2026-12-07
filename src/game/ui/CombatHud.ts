import {
  eventBus,
  type CombatHudUpdatePayload,
  type CombatOutcomePayload,
  type SkillSlotHudState,
} from '@/game/events/EventBus';
import { playerBuildStore } from '@/game/systems/PlayerBuildStore';
import { gameSession } from '@/game/systems/GameSession';

const HUD_STYLE_ID = 'aethelgard-combat-hud-styles';

const HUD_CSS = `
.sao-hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 18px 22px 14px;
}

.sao-top-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.sao-status-panel {
  width: 340px;
  background: linear-gradient(135deg, rgba(10, 18, 36, 0.86), rgba(15, 23, 42, 0.72));
  border: 1px solid rgba(56, 189, 248, 0.55);
  border-left: 4px solid #38bdf8;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55), inset 0 0 18px rgba(56, 189, 248, 0.12);
  padding: 11px 14px 12px;
  clip-path: polygon(0 0, 100% 0, 96% 100%, 0 100%);
  backdrop-filter: blur(6px);
}

.sao-player-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.sao-player-name {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 1.8px;
  text-transform: uppercase;
  color: #e0f2fe;
}

.sao-player-badges {
  display: flex;
  gap: 6px;
}

.sao-badge {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1px;
  padding: 2px 6px;
  border-radius: 2px;
  text-transform: uppercase;
}

.sao-badge-lv {
  background: rgba(56, 189, 248, 0.2);
  border: 1px solid rgba(56, 189, 248, 0.5);
  color: #7dd3fc;
}

.sao-badge-warn {
  background: rgba(239, 68, 68, 0.28);
  border: 1px solid #ef4444;
  color: #fecaca;
  animation: sao-pulse 0.6s infinite alternate;
}

.sao-badge-lock {
  background: rgba(250, 204, 21, 0.22);
  border: 1px solid #facc15;
  color: #fef08a;
}

.sao-badge-guard {
  background: rgba(56, 189, 248, 0.28);
  border: 1px solid #38bdf8;
  color: #e0f2fe;
}

.sao-bar-row {
  margin-bottom: 7px;
}

.sao-bar-row:last-child {
  margin-bottom: 0;
}

.sao-bar-meta {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.6px;
  margin-bottom: 3px;
  color: #cbd5e1;
}

.sao-bar-track {
  position: relative;
  height: 11px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.35);
  overflow: hidden;
  transform: skewX(-16deg);
}

.sao-bar-track.hp-track {
  height: 15px;
  border-color: rgba(248, 250, 252, 0.45);
}

.sao-bar-fill {
  height: 100%;
  width: 100%;
  transition: width 90ms ease-out, background-color 180ms ease;
}

.sao-bar-fill.hp-green {
  background: linear-gradient(90deg, #16a34a, #4ade80);
  box-shadow: 0 0 12px rgba(74, 222, 128, 0.45);
}

.sao-bar-fill.hp-yellow {
  background: linear-gradient(90deg, #ca8a04, #facc15);
  box-shadow: 0 0 12px rgba(250, 204, 21, 0.5);
}

.sao-bar-fill.hp-red {
  background: linear-gradient(90deg, #b91c1c, #f87171);
  box-shadow: 0 0 14px rgba(248, 113, 113, 0.7);
  animation: sao-pulse 0.55s infinite alternate;
}

.sao-bar-fill.stamina-fill {
  background: linear-gradient(90deg, #d97706, #fbbf24);
}

.sao-bar-fill.sp-fill {
  background: linear-gradient(90deg, #0284c7, #22d3ee);
  box-shadow: 0 0 10px rgba(34, 211, 238, 0.45);
}

.sao-arena-panel {
  text-align: right;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.sao-arena-box {
  background: linear-gradient(225deg, rgba(10, 18, 36, 0.86), rgba(15, 23, 42, 0.72));
  border: 1px solid rgba(56, 189, 248, 0.45);
  border-right: 4px solid #38bdf8;
  padding: 9px 14px;
  clip-path: polygon(4% 0, 100% 0, 100% 100%, 0 100%);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.48);
}

.sao-arena-title {
  font-size: 11px;
  letter-spacing: 1.8px;
  color: #7dd3fc;
  text-transform: uppercase;
  font-weight: 700;
}

.sao-enemy-counter {
  font-size: 18px;
  font-weight: 800;
  color: #f8fafc;
  margin-top: 2px;
}

.sao-enemy-counter span {
  color: #f87171;
}

.sao-combo-box {
  opacity: 0;
  transform: translateX(14px) scale(0.92);
  transition: opacity 140ms ease, transform 140ms ease;
  background: rgba(15, 23, 42, 0.82);
  border: 1px solid rgba(34, 211, 238, 0.6);
  border-right: 4px solid #22d3ee;
  padding: 6px 14px;
  text-align: right;
}

.sao-combo-box.active {
  opacity: 1;
  transform: translateX(0) scale(1);
}

.sao-combo-num {
  font-size: 28px;
  font-weight: 900;
  line-height: 1;
  color: #38bdf8;
  text-shadow: 0 0 14px rgba(56, 189, 248, 0.75);
}

.sao-combo-label {
  font-size: 10px;
  letter-spacing: 2px;
  color: #bae6fd;
  font-weight: 700;
}

.sao-tree-btn {
  pointer-events: auto;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  background: linear-gradient(135deg, rgba(14, 165, 233, 0.25), rgba(15, 23, 42, 0.88));
  border: 1px solid rgba(56, 189, 248, 0.72);
  border-right: 4px solid #38bdf8;
  color: #e0f2fe;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1.2px;
  text-transform: uppercase;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  transition: background 130ms ease, transform 100ms ease, box-shadow 130ms ease;
}

.sao-tree-btn:hover {
  background: linear-gradient(135deg, rgba(56, 189, 248, 0.42), rgba(15, 23, 42, 0.92));
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.55);
  transform: translateY(-1px);
}

.sao-top-actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.sao-col-pill {
  padding: 6px 12px;
  background: rgba(10, 18, 36, 0.88);
  border: 1px solid rgba(250, 204, 21, 0.65);
  border-right: 3px solid #facc15;
  color: #fde047;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
}

.sao-crystals-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.sao-crystal-slot {
  pointer-events: auto;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  background: rgba(10, 18, 36, 0.86);
  border: 1px solid rgba(56, 189, 248, 0.48);
  color: #e2e8f0;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.7px;
  transition: background 120ms ease, transform 90ms ease, opacity 120ms ease;
}

.sao-crystal-slot:hover:not(.empty) {
  background: rgba(56, 189, 248, 0.25);
  transform: translateY(-1px);
}

.sao-crystal-slot.empty {
  opacity: 0.42;
  border-color: rgba(148, 163, 184, 0.28);
}

.sao-crystal-key {
  padding: 1px 5px;
  background: rgba(56, 189, 248, 0.22);
  border: 1px solid rgba(56, 189, 248, 0.7);
  color: #f8fafc;
  font-size: 10px;
}

.sao-crystal-slot.heal .sao-crystal-key {
  border-color: #4ade80;
  background: rgba(34, 197, 94, 0.24);
  color: #bbf7d0;
}

.sao-crystal-slot.antidote .sao-crystal-key {
  border-color: #c084fc;
  background: rgba(168, 85, 247, 0.24);
  color: #f3e8ff;
}

.sao-crystal-slot.teleport .sao-crystal-key {
  border-color: #38bdf8;
  background: rgba(14, 165, 233, 0.24);
  color: #e0f2fe;
}

.sao-crystal-qty {
  color: #fde047;
  font-size: 12px;
}

.sao-tree-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: #facc15;
  color: #070b14;
  font-size: 11px;
  font-weight: 900;
  box-shadow: 0 0 10px rgba(250, 204, 21, 0.75);
}

.sao-toast {
  position: absolute;
  top: 18px;
  left: 50%;
  transform: translateX(-50%) translateY(-10px);
  opacity: 0;
  pointer-events: none;
  padding: 8px 18px;
  background: rgba(10, 18, 36, 0.92);
  border: 1px solid #38bdf8;
  border-left: 4px solid #38bdf8;
  color: #e0f2fe;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1px;
  text-transform: uppercase;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.55);
  transition: opacity 150ms ease, transform 150ms ease;
}

.sao-toast.visible {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}

.sao-toast.loot {
  border-color: #facc15;
  border-left-color: #facc15;
  color: #fef08a;
}

.sao-toast.warning {
  border-color: #f59e0b;
  border-left-color: #f59e0b;
  color: #fde68a;
}

.sao-toast.danger {
  border-color: #ef4444;
  border-left-color: #ef4444;
  color: #fecaca;
}

.sao-parry-banner {
  position: absolute;
  top: 22%;
  left: 50%;
  transform: translate(-50%, -50%) scale(0.82);
  opacity: 0;
  pointer-events: none;
  text-align: center;
  padding: 10px 28px;
  background: linear-gradient(90deg, transparent, rgba(250, 204, 21, 0.24), transparent);
  border-top: 2px solid #fde047;
  border-bottom: 2px solid #fde047;
  transition: opacity 120ms ease, transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
}

.sao-parry-banner.visible {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
}

.sao-parry-title {
  font-size: 24px;
  font-weight: 900;
  letter-spacing: 3px;
  color: #fef08a;
  text-shadow: 0 0 18px rgba(250, 204, 21, 0.9);
}

.sao-parry-sub {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 1.5px;
  color: #e0f2fe;
  margin-top: 2px;
}

.sao-bottom-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.sao-skills-row {
  display: flex;
  gap: 14px;
  align-items: center;
}

.sao-skill-slot {
  position: relative;
  width: 176px;
  padding: 9px 12px;
  background: linear-gradient(135deg, rgba(10, 18, 36, 0.88), rgba(15, 23, 42, 0.78));
  border: 1px solid rgba(56, 189, 248, 0.65);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5), inset 0 0 14px rgba(56, 189, 248, 0.14);
  overflow: hidden;
  transition: border-color 140ms ease, opacity 140ms ease, transform 120ms ease;
}

.sao-skill-slot.unavailable {
  opacity: 0.52;
  border-color: rgba(148, 163, 184, 0.35);
}

.sao-skill-slot.ready {
  border-color: var(--skill-aura, #38bdf8);
  box-shadow: 0 0 16px rgba(56, 189, 248, 0.32), inset 0 0 12px rgba(56, 189, 248, 0.16);
}

.sao-skill-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.sao-skill-key {
  font-size: 12px;
  font-weight: 800;
  padding: 1px 7px;
  border-radius: 2px;
  background: rgba(56, 189, 248, 0.25);
  border: 1px solid var(--skill-aura, #38bdf8);
  color: #f8fafc;
}

.sao-skill-cost {
  font-size: 11px;
  font-weight: 700;
  color: #22d3ee;
}

.sao-skill-name {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.8px;
  color: #f1f5f9;
  text-transform: uppercase;
}

.sao-skill-cd-overlay {
  position: absolute;
  inset: 0;
  background: rgba(7, 11, 20, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 800;
  color: #cbd5e1;
  letter-spacing: 1px;
  opacity: 0;
  transition: opacity 80ms linear;
}

.sao-skill-cd-overlay.active {
  opacity: 1;
}

.sao-controls-bar {
  background: rgba(7, 11, 20, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.24);
  padding: 5px 16px;
  border-radius: 4px;
  font-size: 11px;
  color: #cbd5e1;
  letter-spacing: 0.4px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.sao-controls-bar b {
  color: #7dd3fc;
  font-weight: 700;
}

.sao-outcome-overlay {
  position: absolute;
  inset: 0;
  background: rgba(5, 9, 18, 0.74);
  backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  pointer-events: none;
  transition: opacity 220ms ease;
}

.sao-outcome-overlay.visible {
  opacity: 1;
}

.sao-outcome-card {
  width: 470px;
  max-width: 92vw;
  background: linear-gradient(160deg, rgba(15, 23, 42, 0.95), rgba(7, 11, 20, 0.96));
  border: 1px solid rgba(56, 189, 248, 0.65);
  border-top: 4px solid #38bdf8;
  padding: 28px 30px 26px;
  text-align: center;
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.75);
}

.sao-outcome-card.defeat {
  border-color: rgba(239, 68, 68, 0.65);
  border-top-color: #ef4444;
}

.sao-outcome-kicker {
  font-size: 11px;
  letter-spacing: 3px;
  text-transform: uppercase;
  color: #7dd3fc;
  margin-bottom: 6px;
}

.sao-outcome-card.defeat .sao-outcome-kicker {
  color: #fca5a5;
}

.sao-outcome-title {
  font-size: 40px;
  font-weight: 900;
  letter-spacing: 4px;
  margin-bottom: 10px;
  color: #f8fafc;
  text-shadow: 0 0 24px rgba(56, 189, 248, 0.75);
}

.sao-outcome-card.defeat .sao-outcome-title {
  color: #fecaca;
  text-shadow: 0 0 24px rgba(239, 68, 68, 0.75);
}

.sao-outcome-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin: 18px 0 22px;
  padding: 12px 10px;
  background: rgba(15, 23, 42, 0.7);
  border: 1px solid rgba(148, 163, 184, 0.22);
}

.sao-stat-val {
  font-size: 20px;
  font-weight: 800;
  color: #38bdf8;
}

.sao-outcome-card.defeat .sao-stat-val {
  color: #f87171;
}

.sao-stat-lbl {
  font-size: 10px;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: #94a3b8;
  margin-top: 2px;
}

.sao-outcome-actions {
  display: flex;
  justify-content: center;
  gap: 12px;
}

.sao-btn {
  pointer-events: auto;
  cursor: pointer;
  padding: 11px 20px;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  border: 1px solid #38bdf8;
  background: rgba(14, 165, 233, 0.22);
  color: #f8fafc;
  transition: background 140ms ease, transform 100ms ease, box-shadow 140ms ease;
}

.sao-btn:hover {
  background: rgba(56, 189, 248, 0.38);
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.55);
  transform: translateY(-1px);
}

.sao-btn-secondary {
  border-color: rgba(148, 163, 184, 0.55);
  background: rgba(30, 41, 59, 0.75);
  color: #cbd5e1;
}

.sao-btn-secondary:hover {
  background: rgba(51, 65, 85, 0.9);
  box-shadow: 0 0 14px rgba(148, 163, 184, 0.35);
}

@keyframes sao-pulse {
  from {
    opacity: 0.72;
  }
  to {
    opacity: 1;
  }
}
`;

export class CombatHud {
  private root: HTMLElement | null = null;
  private container: HTMLDivElement | null = null;
  private unsubscribers: Array<() => void> = [];
  private parryTimeoutId: number | null = null;
  private toastTimeoutId: number | null = null;
  private renderedSkillSignature = '';

  // Referências DOM cacheadas para atualização fluida sem recriar nós
  private hpFillEl: HTMLDivElement | null = null;
  private hpTextEl: HTMLSpanElement | null = null;
  private staminaFillEl: HTMLDivElement | null = null;
  private staminaTextEl: HTMLSpanElement | null = null;
  private spFillEl: HTMLDivElement | null = null;
  private spTextEl: HTMLSpanElement | null = null;
  private stateBadgeEl: HTMLSpanElement | null = null;
  private enemyCounterEl: HTMLDivElement | null = null;
  private comboBoxEl: HTMLDivElement | null = null;
  private comboNumEl: HTMLDivElement | null = null;
  private treePointsBadgeEl: HTMLSpanElement | null = null;
  private colPillEl: HTMLSpanElement | null = null;
  private crystalHealBtn: HTMLButtonElement | null = null;
  private crystalAntidoteBtn: HTMLButtonElement | null = null;
  private crystalTeleportBtn: HTMLButtonElement | null = null;
  private toastEl: HTMLDivElement | null = null;
  private parryBannerEl: HTMLDivElement | null = null;
  private parrySubEl: HTMLDivElement | null = null;
  private skillsRowEl: HTMLDivElement | null = null;
  private outcomeOverlayEl: HTMLDivElement | null = null;
  private outcomeCardEl: HTMLDivElement | null = null;
  private outcomeKickerEl: HTMLDivElement | null = null;
  private outcomeTitleEl: HTMLDivElement | null = null;
  private outcomeStatsEl: HTMLDivElement | null = null;

  mount(): void {
    this.ensureStyles();
    this.root = document.getElementById('hud-root');
    if (!this.root) return;

    const existingHud = this.root.querySelector('.sao-hud');
    if (existingHud) {
      existingHud.remove();
    }

    const container = document.createElement('div');
    container.className = 'sao-hud';
    container.innerHTML = `
      <div class="sao-top-row">
        <div class="sao-status-panel">
          <div class="sao-player-header">
            <span class="sao-player-name">ESPADACHIM • VANGUARD</span>
            <div class="sao-player-badges">
              <span class="sao-badge sao-badge-lv">NV. 1</span>
              <span class="sao-badge" data-role="state-badge" style="display:none"></span>
            </div>
          </div>
          <div class="sao-bar-row">
            <div class="sao-bar-meta">
              <span>HP</span>
              <span data-role="hp-text">312 / 312</span>
            </div>
            <div class="sao-bar-track hp-track">
              <div class="sao-bar-fill hp-green" data-role="hp-fill"></div>
            </div>
          </div>
          <div class="sao-bar-row">
            <div class="sao-bar-meta">
              <span>STAMINA</span>
              <span data-role="stamina-text">140 / 140</span>
            </div>
            <div class="sao-bar-track">
              <div class="sao-bar-fill stamina-fill" data-role="stamina-fill"></div>
            </div>
          </div>
          <div class="sao-bar-row">
            <div class="sao-bar-meta">
              <span>SP / FOCO</span>
              <span data-role="sp-text">124 / 124</span>
            </div>
            <div class="sao-bar-track">
              <div class="sao-bar-fill sp-fill" data-role="sp-fill"></div>
            </div>
          </div>
        </div>

        <div class="sao-arena-panel">
          <div class="sao-arena-box">
            <div class="sao-arena-title">ANDAR 1 • CATACUMBAS DE VALBANNA</div>
            <div class="sao-enemy-counter" data-role="enemy-counter">INIMIGOS: <span>3</span> / 3</div>
          </div>
          <div class="sao-top-actions">
            <span class="sao-col-pill" data-role="col-pill">0 COL</span>
            <button type="button" class="sao-tree-btn" data-action="open-rpg-menu" style="border-color:rgba(250,204,21,0.72);border-right-color:#facc15;">
              <span>MENU [I]</span>
            </button>
            <button type="button" class="sao-tree-btn" data-action="open-skill-tree">
              <span>ÁRVORE [T]</span>
              <span class="sao-tree-badge" data-role="tree-points-badge" style="display:none">0</span>
            </button>
          </div>
          <div class="sao-combo-box" data-role="combo-box">
            <div class="sao-combo-num" data-role="combo-num">0</div>
            <div class="sao-combo-label">HIT COMBO</div>
          </div>
        </div>
      </div>

      <div class="sao-toast" data-role="toast"></div>

      <div class="sao-parry-banner" data-role="parry-banner">
        <div class="sao-parry-title">PARRY PERFEITO!</div>
        <div class="sao-parry-sub" data-role="parry-sub">+15 SP • INIMIGO EXPOSTO (2.2x)</div>
      </div>

      <div class="sao-bottom-area">
        <div class="sao-crystals-row">
          <button type="button" class="sao-crystal-slot heal" data-action="use-crystal" data-item-id="item-healing-crystal">
            <span class="sao-crystal-key">H</span>
            <span>CURA</span>
            <span class="sao-crystal-qty" data-role="qty-heal">x0</span>
          </button>
          <button type="button" class="sao-crystal-slot antidote" data-action="use-crystal" data-item-id="item-antidote-crystal">
            <span class="sao-crystal-key">C</span>
            <span>ANTÍDOTO</span>
            <span class="sao-crystal-qty" data-role="qty-antidote">x0</span>
          </button>
          <button type="button" class="sao-crystal-slot teleport" data-action="use-crystal" data-item-id="item-teleport-crystal">
            <span class="sao-crystal-key">V</span>
            <span>TELEPORTE</span>
            <span class="sao-crystal-qty" data-role="qty-teleport">x0</span>
          </button>
        </div>
        <div class="sao-skills-row" data-role="skills-row"></div>
        <div class="sao-controls-bar">
          <span><b>WASD</b> Mover</span> •
          <span><b>Click / J</b> Leve</span> •
          <span><b>K</b> Pesado</span> •
          <span><b>Q / E / R / F</b> Skills</span> •
          <span><b>Space</b> Esquiva</span> •
          <span><b>RightClick / L</b> Parry</span> •
          <span><b>H/C/V</b> Cristais</span> •
          <span><b>I</b> Menu</span> •
          <span><b>T</b> Árvore</span>
        </div>
      </div>

      <div class="sao-outcome-overlay" data-role="outcome-overlay">
        <div class="sao-outcome-card" data-role="outcome-card">
          <div class="sao-outcome-kicker" data-role="outcome-kicker">ARENA CONCLUÍDA</div>
          <div class="sao-outcome-title" data-role="outcome-title">VITÓRIA</div>
          <div class="sao-outcome-stats" data-role="outcome-stats"></div>
          <div class="sao-outcome-actions">
            <button type="button" class="sao-btn" data-action="restart">REINICIAR ARENA</button>
            <button type="button" class="sao-btn sao-btn-secondary" data-action="title">VOLTAR AO TÍTULO</button>
          </div>
        </div>
      </div>
    `;

    this.root.appendChild(container);
    this.container = container;

    this.hpFillEl = container.querySelector('[data-role="hp-fill"]');
    this.hpTextEl = container.querySelector('[data-role="hp-text"]');
    this.staminaFillEl = container.querySelector('[data-role="stamina-fill"]');
    this.staminaTextEl = container.querySelector('[data-role="stamina-text"]');
    this.spFillEl = container.querySelector('[data-role="sp-fill"]');
    this.spTextEl = container.querySelector('[data-role="sp-text"]');
    this.stateBadgeEl = container.querySelector('[data-role="state-badge"]');
    this.enemyCounterEl = container.querySelector('[data-role="enemy-counter"]');
    this.comboBoxEl = container.querySelector('[data-role="combo-box"]');
    this.comboNumEl = container.querySelector('[data-role="combo-num"]');
    this.treePointsBadgeEl = container.querySelector('[data-role="tree-points-badge"]');
    this.colPillEl = container.querySelector('[data-role="col-pill"]');
    this.crystalHealBtn = container.querySelector<HTMLButtonElement>('[data-item-id="item-healing-crystal"]');
    this.crystalAntidoteBtn = container.querySelector<HTMLButtonElement>('[data-item-id="item-antidote-crystal"]');
    this.crystalTeleportBtn = container.querySelector<HTMLButtonElement>('[data-item-id="item-teleport-crystal"]');
    this.toastEl = container.querySelector('[data-role="toast"]');
    this.parryBannerEl = container.querySelector('[data-role="parry-banner"]');
    this.parrySubEl = container.querySelector('[data-role="parry-sub"]');
    this.skillsRowEl = container.querySelector('[data-role="skills-row"]');
    this.outcomeOverlayEl = container.querySelector('[data-role="outcome-overlay"]');
    this.outcomeCardEl = container.querySelector('[data-role="outcome-card"]');
    this.outcomeKickerEl = container.querySelector('[data-role="outcome-kicker"]');
    this.outcomeTitleEl = container.querySelector('[data-role="outcome-title"]');
    this.outcomeStatsEl = container.querySelector('[data-role="outcome-stats"]');

    const restartBtn = container.querySelector<HTMLButtonElement>('[data-action="restart"]');
    const titleBtn = container.querySelector<HTMLButtonElement>('[data-action="title"]');
    const treeBtn = container.querySelector<HTMLButtonElement>('[data-action="open-skill-tree"]');
    const rpgBtn = container.querySelector<HTMLButtonElement>('[data-action="open-rpg-menu"]');

    restartBtn?.addEventListener('click', () => {
      eventBus.emit('combat:action-request', { action: 'restart' });
    });
    titleBtn?.addEventListener('click', () => {
      eventBus.emit('combat:action-request', { action: 'title' });
    });
    treeBtn?.addEventListener('click', () => {
      eventBus.emit('ui:toggle-skill-tree', {});
    });
    rpgBtn?.addEventListener('click', () => {
      eventBus.emit('ui:toggle-rpg-menu', {});
    });

    const crystalBtns = [this.crystalHealBtn, this.crystalAntidoteBtn, this.crystalTeleportBtn];
    for (const btn of crystalBtns) {
      btn?.addEventListener('click', () => {
        const itemId = btn.dataset.itemId;
        if (itemId) {
          eventBus.emit('combat:use-consumable', { itemId });
        }
      });
    }

    this.updateTreePointsBadge(playerBuildStore.getState().availablePoints);
    this.updateSessionHud();

    this.unsubscribers.push(
      eventBus.on('combat:hud-update', (payload) => this.updateStats(payload)),
      eventBus.on('combat:skill-cooldown', ({ skills }) => this.updateSkills(skills)),
      eventBus.on('combat:parry-flash', ({ spGained, targetName }) =>
        this.showParryFlash(spGained, targetName)
      ),
      eventBus.on('combat:outcome', (payload) => this.showOutcome(payload)),
      eventBus.on('build:changed', ({ state }) => this.updateTreePointsBadge(state.availablePoints)),
      eventBus.on('session:changed', () => this.updateSessionHud()),
      eventBus.on('ui:notification', ({ message, tone }) => this.showToast(message, tone))
    );
  }

  private ensureStyles(): void {
    if (document.getElementById(HUD_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = HUD_STYLE_ID;
    style.textContent = HUD_CSS;
    document.head.appendChild(style);
  }

  private updateStats(data: CombatHudUpdatePayload): void {
    const hpRatio = data.maxHp > 0 ? Math.max(0, Math.min(1, data.hp / data.maxHp)) : 0;
    const staminaRatio =
      data.maxStamina > 0 ? Math.max(0, Math.min(1, data.stamina / data.maxStamina)) : 0;
    const spRatio = data.maxSp > 0 ? Math.max(0, Math.min(1, data.sp / data.maxSp)) : 0;

    if (this.hpFillEl) {
      this.hpFillEl.style.width = `${(hpRatio * 100).toFixed(1)}%`;
      this.hpFillEl.classList.remove('hp-green', 'hp-yellow', 'hp-red');
      if (hpRatio > 0.5) {
        this.hpFillEl.classList.add('hp-green');
      } else if (hpRatio >= 0.25) {
        this.hpFillEl.classList.add('hp-yellow');
      } else {
        this.hpFillEl.classList.add('hp-red');
      }
    }
    if (this.hpTextEl) {
      this.hpTextEl.textContent = `${Math.max(0, Math.floor(data.hp))} / ${Math.floor(data.maxHp)}`;
    }

    if (this.staminaFillEl) {
      this.staminaFillEl.style.width = `${(staminaRatio * 100).toFixed(1)}%`;
    }
    if (this.staminaTextEl) {
      this.staminaTextEl.textContent = `${Math.floor(data.stamina)} / ${Math.floor(data.maxStamina)}`;
    }

    if (this.spFillEl) {
      this.spFillEl.style.width = `${(spRatio * 100).toFixed(1)}%`;
    }
    if (this.spTextEl) {
      this.spTextEl.textContent = `${Math.floor(data.sp)} / ${Math.floor(data.maxSp)}`;
    }

    if (this.stateBadgeEl) {
      if (data.isGuardBroken) {
        this.stateBadgeEl.style.display = 'inline-block';
        this.stateBadgeEl.className = 'sao-badge sao-badge-warn';
        this.stateBadgeEl.textContent = 'GUARD BREAK';
      } else if (data.isPostMotionLock) {
        this.stateBadgeEl.style.display = 'inline-block';
        this.stateBadgeEl.className = 'sao-badge sao-badge-lock';
        this.stateBadgeEl.textContent = 'MOTION LOCK';
      } else if (data.isBlocking) {
        this.stateBadgeEl.style.display = 'inline-block';
        this.stateBadgeEl.className = 'sao-badge sao-badge-guard';
        this.stateBadgeEl.textContent = 'GUARD';
      } else {
        this.stateBadgeEl.style.display = 'none';
      }
    }

    if (this.enemyCounterEl) {
      this.enemyCounterEl.innerHTML = `INIMIGOS: <span>${data.enemiesRemaining}</span> / ${data.totalEnemies}`;
    }

    if (this.comboBoxEl && this.comboNumEl) {
      if (data.comboCount >= 2) {
        this.comboBoxEl.classList.add('active');
        this.comboNumEl.textContent = `${data.comboCount}`;
      } else {
        this.comboBoxEl.classList.remove('active');
      }
    }
  }

  private updateSkills(skills: SkillSlotHudState[]): void {
    if (!this.skillsRowEl) return;

    const signature = skills.map((s) => `${s.id}:${s.key}`).join('|');
    if (this.renderedSkillSignature !== signature) {
      this.renderedSkillSignature = signature;
      this.skillsRowEl.innerHTML = skills
        .map(
          (skill) => `
          <div class="sao-skill-slot" data-skill-id="${skill.id}" style="--skill-aura:${skill.auraColor}">
            <div class="sao-skill-top">
              <span class="sao-skill-key">[${skill.key}]</span>
              <span class="sao-skill-cost">${skill.spCost} SP</span>
            </div>
            <div class="sao-skill-name">${skill.name}</div>
            <div class="sao-skill-cd-overlay" data-role="cd-overlay"></div>
          </div>
        `
        )
        .join('');
    }

    for (const skill of skills) {
      const slot = this.skillsRowEl.querySelector<HTMLDivElement>(
        `[data-skill-id="${skill.id}"]`
      );
      if (!slot) continue;

      const onCooldown = skill.cooldownMs > 0;
      const isReady = !onCooldown && skill.canAfford;
      slot.classList.toggle('ready', isReady);
      slot.classList.toggle('unavailable', !isReady);

      const overlay = slot.querySelector<HTMLDivElement>('[data-role="cd-overlay"]');
      if (overlay) {
        if (onCooldown) {
          overlay.classList.add('active');
          overlay.textContent = `${(skill.cooldownMs / 1000).toFixed(1)}s`;
        } else {
          overlay.classList.remove('active');
          overlay.textContent = '';
        }
      }
    }
  }

  private showParryFlash(spGained: number, targetName: string): void {
    if (!this.parryBannerEl || !this.parrySubEl) return;

    this.parrySubEl.textContent = `+${spGained} SP • ${targetName.toUpperCase()} EXPOSTO (2.2x)`;
    this.parryBannerEl.classList.add('visible');

    if (this.parryTimeoutId !== null) {
      window.clearTimeout(this.parryTimeoutId);
    }
    this.parryTimeoutId = window.setTimeout(() => {
      this.parryBannerEl?.classList.remove('visible');
      this.parryTimeoutId = null;
    }, 1100);
  }

  private showOutcome(data: CombatOutcomePayload): void {
    if (
      !this.outcomeOverlayEl ||
      !this.outcomeCardEl ||
      !this.outcomeKickerEl ||
      !this.outcomeTitleEl ||
      !this.outcomeStatsEl
    ) {
      return;
    }

    const isVictory = data.outcome === 'victory';
    this.outcomeCardEl.classList.toggle('defeat', !isVictory);
    this.outcomeKickerEl.textContent = isVictory
      ? 'CONGRATULATIONS • ARENA LIMPA'
      : 'AVATAR ESTILHAÇADO • VOCÊ CAIU';
    this.outcomeTitleEl.textContent = isVictory ? 'VITÓRIA' : 'DERROTA';

    const seconds = (data.elapsedMs / 1000).toFixed(1);
    this.outcomeStatsEl.innerHTML = `
      <div>
        <div class="sao-stat-val">${seconds}s</div>
        <div class="sao-stat-lbl">TEMPO</div>
      </div>
      <div>
        <div class="sao-stat-val">${data.parriesLanded}</div>
        <div class="sao-stat-lbl">PARRIES</div>
      </div>
      <div>
        <div class="sao-stat-val">${data.maxCombo}</div>
        <div class="sao-stat-lbl">COMBO MÁX</div>
      </div>
    `;

    this.outcomeOverlayEl.classList.add('visible');
  }

  private updateTreePointsBadge(points: number): void {
    if (!this.treePointsBadgeEl) return;
    if (points > 0) {
      this.treePointsBadgeEl.style.display = 'inline-flex';
      this.treePointsBadgeEl.textContent = `+${points}`;
    } else {
      this.treePointsBadgeEl.style.display = 'none';
    }
  }

  private updateSessionHud(): void {
    const save = gameSession.getActiveSave();
    if (this.colPillEl) {
      this.colPillEl.textContent = `${save.col} COL`;
    }

    const updateCrystal = (
      btn: HTMLButtonElement | null,
      qtyRole: string,
      itemId: string
    ): void => {
      if (!btn) return;
      const qty = save.inventory[itemId] ?? 0;
      const qtyEl = btn.querySelector<HTMLSpanElement>(`[data-role="${qtyRole}"]`);
      if (qtyEl) qtyEl.textContent = `x${qty}`;
      btn.classList.toggle('empty', qty <= 0);
    };

    updateCrystal(this.crystalHealBtn, 'qty-heal', 'item-healing-crystal');
    updateCrystal(this.crystalAntidoteBtn, 'qty-antidote', 'item-antidote-crystal');
    updateCrystal(this.crystalTeleportBtn, 'qty-teleport', 'item-teleport-crystal');
  }

  private showToast(message: string, tone: 'info' | 'warning' | 'danger' | 'loot'): void {
    if (!this.toastEl) return;
    this.toastEl.className = `sao-toast ${tone} visible`;
    this.toastEl.textContent = message;

    if (this.toastTimeoutId !== null) {
      window.clearTimeout(this.toastTimeoutId);
    }
    this.toastTimeoutId = window.setTimeout(() => {
      this.toastEl?.classList.remove('visible');
      this.toastTimeoutId = null;
    }, 2600);
  }

  destroy(): void {
    if (this.parryTimeoutId !== null) {
      window.clearTimeout(this.parryTimeoutId);
      this.parryTimeoutId = null;
    }
    if (this.toastTimeoutId !== null) {
      window.clearTimeout(this.toastTimeoutId);
      this.toastTimeoutId = null;
    }
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    this.renderedSkillSignature = '';
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.root = null;
  }
}
