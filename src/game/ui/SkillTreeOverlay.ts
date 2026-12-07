import type { SkillBranch, SkillNode, SkillNodeType } from '@/types/skills';
import { playerBuildStore } from '@/game/systems/PlayerBuildStore';
import type { AggregatedSkillBonuses } from '@/game/systems/SkillTreeEngine';
import { eventBus } from '@/game/events/EventBus';

const OVERLAY_STYLE_ID = 'aethelgard-skilltree-styles';
const WORLD_OFFSET_X = 1100;
const WORLD_OFFSET_Y = 900;
const WORLD_WIDTH = 2200;
const WORLD_HEIGHT = 1800;

const BRANCH_META: Record<
  SkillBranch,
  { label: string; shortLabel: string; color: string; symbol: string }
> = {
  weapon_mastery: {
    label: 'Maestria de Armas',
    shortLabel: 'ARMAS',
    color: '#38bdf8',
    symbol: '⚔',
  },
  combat_arts: {
    label: 'Artes de Combate',
    shortLabel: 'SWORD SKILLS',
    color: '#facc15',
    symbol: '✦',
  },
  survival_exploration: {
    label: 'Sobrevivência & Exploração',
    shortLabel: 'SOBREVIVÊNCIA',
    color: '#34d399',
    symbol: '◈',
  },
  passives_synergies: {
    label: 'Passivas & Sinergias',
    shortLabel: 'PASSIVAS',
    color: '#f43f5e',
    symbol: '❖',
  },
};

const TYPE_LABEL: Record<SkillNodeType, string> = {
  mastery: 'MAESTRIA',
  active: 'SWORD SKILL / ATIVA',
  passive: 'PASSIVA',
  keystone: 'KEYSTONE',
};

const MODIFIER_LABELS: Record<string, string> = {
  atkPercent: 'ATK',
  defPercent: 'DEF',
  maxHpFlat: 'MaxHP',
  maxHpPercent: 'MaxHP',
  maxStaminaFlat: 'MaxStamina',
  maxSpFlat: 'MaxSP',
  critRateBonus: 'Taxa Crítica',
  critMultBonus: 'Dano Crítico',
  moveSpeedPercent: 'Velocidade',
  poiseDamagePercent: 'Dano de Postura',
  skillDamagePercent: 'Dano de Sword Skills',
  armorPenPercent: 'Penetração de DEF',
  lightStaminaDiscount: 'Custo Stamina (Leve)',
  lightRecoveryReduce: 'Recovery (Leve)',
  blockMitigationBonus: 'Mitigação de Bloqueio',
  parryWindowBonusMs: 'Janela de Parry',
  parryStaminaRecover: 'Stamina no Parry',
  parrySpBonus: 'SP Extra no Parry',
  exposeMultBonus: 'Dano em Exposto',
  exposeDurationBonusMs: 'Duração de Exposto',
  lowHpDamageBonus: 'ATK (HP < 35%)',
  lowHpCritRateBonus: 'Crítico (HP < 35%)',
  lowHpMoveSpeedBonus: 'Velocidade (HP < 35%)',
  bleedOnCrit: 'Sangramento em Crítico/Skill',
  hemorrhageBurstMult: 'Explosão de Hemorragia',
  multiEnemyDefBonus: 'DEF (2+ Inimigos)',
  multiEnemyDamageBonus: 'Dano (2+ Inimigos)',
  evasiveFocusSpGain: 'SP na Esquiva Perfeita',
  evasiveFocusAtkBonus: 'ATK pós-Esquiva Perfeita',
  staggerStaminaRecover: 'Stamina ao Quebrar Postura',
  staggerCooldownReduceMs: 'Redução de CD no Stagger',
  lastAttackerDamageBonus: 'Dano em Alvo < 25% HP',
  skillConnectEnabled: 'Skill Connect (Cancelamento)',
  ironWillEnabled: 'Vontade de Sobreviver (1x)',
  dualBladesEnabled: 'Empunhadura Dupla',
};

const OVERLAY_CSS = `
.sao-st-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: none;
  flex-direction: column;
  background: radial-gradient(circle at 50% 35%, rgba(14, 28, 56, 0.94), rgba(5, 9, 20, 0.97));
  backdrop-filter: blur(10px);
  color: #f8fafc;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  user-select: none;
}

.sao-st-overlay.open {
  display: flex;
  animation: sao-st-fade-in 150ms ease-out;
}

@keyframes sao-st-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.sao-st-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 20px;
  background: linear-gradient(90deg, rgba(10, 20, 42, 0.96), rgba(15, 29, 58, 0.88));
  border-bottom: 1px solid rgba(56, 189, 248, 0.48);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.45);
}

.sao-st-title-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sao-st-kicker {
  font-size: 10px;
  letter-spacing: 2.5px;
  color: #7dd3fc;
  text-transform: uppercase;
  font-weight: 700;
}

.sao-st-title {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 1.8px;
  color: #f8fafc;
}

.sao-st-header-stats {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.sao-st-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(56, 189, 248, 0.45);
  border-radius: 4px;
  font-size: 12px;
  font-weight: 700;
}

.sao-st-pill-points {
  border-color: rgba(250, 204, 21, 0.75);
  background: rgba(250, 204, 21, 0.14);
  color: #fef08a;
}

.sao-st-pill-bonuses {
  display: flex;
  gap: 10px;
  font-size: 11px;
  color: #bae6fd;
  max-width: 440px;
  flex-wrap: wrap;
}

.sao-st-bonus-tag {
  background: rgba(56, 189, 248, 0.14);
  border: 1px solid rgba(56, 189, 248, 0.35);
  padding: 2px 7px;
  border-radius: 3px;
  font-weight: 700;
  color: #e0f2fe;
}

.sao-st-close-btn {
  cursor: pointer;
  padding: 7px 14px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1px;
  background: rgba(239, 68, 68, 0.18);
  border: 1px solid rgba(239, 68, 68, 0.65);
  color: #fecaca;
  border-radius: 3px;
  transition: background 120ms ease, box-shadow 120ms ease;
}

.sao-st-close-btn:hover {
  background: rgba(239, 68, 68, 0.36);
  box-shadow: 0 0 12px rgba(239, 68, 68, 0.45);
}

.sao-st-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 20px;
  background: rgba(8, 15, 32, 0.88);
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
  flex-wrap: wrap;
}

.sao-st-search-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sao-st-search {
  width: 260px;
  padding: 6px 11px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(56, 189, 248, 0.45);
  border-radius: 4px;
  color: #f8fafc;
  font-size: 12px;
  outline: none;
}

.sao-st-search:focus {
  border-color: #38bdf8;
  box-shadow: 0 0 10px rgba(56, 189, 248, 0.35);
}

.sao-st-filters {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.sao-st-filter-btn {
  cursor: pointer;
  padding: 5px 11px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.6px;
  background: rgba(15, 23, 42, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.32);
  color: #cbd5e1;
  border-radius: 3px;
  transition: all 120ms ease;
}

.sao-st-filter-btn:hover {
  border-color: rgba(56, 189, 248, 0.65);
  color: #f8fafc;
}

.sao-st-filter-btn.active {
  background: rgba(56, 189, 248, 0.24);
  border-color: #38bdf8;
  color: #f8fafc;
  box-shadow: 0 0 10px rgba(56, 189, 248, 0.3);
}

.sao-st-zoom-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sao-st-zoom-btn {
  cursor: pointer;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 800;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(56, 189, 248, 0.45);
  color: #e0f2fe;
  border-radius: 3px;
}

.sao-st-zoom-btn:hover {
  background: rgba(56, 189, 248, 0.25);
}

.sao-st-zoom-label {
  font-size: 11px;
  font-weight: 700;
  color: #7dd3fc;
  min-width: 44px;
  text-align: center;
}

.sao-st-body {
  flex: 1;
  display: flex;
  min-height: 0;
  position: relative;
}

.sao-st-viewport {
  flex: 1;
  position: relative;
  overflow: hidden;
  cursor: grab;
  background:
    radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.08) 0%, transparent 62%),
    linear-gradient(rgba(56, 189, 248, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(56, 189, 248, 0.04) 1px, transparent 1px);
  background-size: 100% 100%, 48px 48px, 48px 48px;
}

.sao-st-viewport.panning {
  cursor: grabbing;
}

.sao-st-world {
  position: absolute;
  top: 0;
  left: 0;
  width: ${WORLD_WIDTH}px;
  height: ${WORLD_HEIGHT}px;
  transform-origin: 0 0;
}

.sao-st-edges-svg {
  position: absolute;
  inset: 0;
  width: ${WORLD_WIDTH}px;
  height: ${WORLD_HEIGHT}px;
  pointer-events: none;
  overflow: visible;
}

.sao-st-edge {
  stroke: rgba(148, 163, 184, 0.28);
  stroke-width: 2.5;
  fill: none;
  transition: stroke 140ms ease, opacity 140ms ease, stroke-width 140ms ease;
}

.sao-st-edge.root-link {
  stroke: rgba(56, 189, 248, 0.22);
  stroke-dasharray: 6 6;
  stroke-width: 1.8;
}

.sao-st-edge.unlocked {
  stroke: #38bdf8;
  stroke-width: 3.4;
  filter: drop-shadow(0 0 6px rgba(56, 189, 248, 0.75));
}

.sao-st-edge.highlighted {
  stroke: #facc15;
  stroke-width: 4;
  filter: drop-shadow(0 0 8px rgba(250, 204, 21, 0.9));
}

.sao-st-edge.dimmed {
  opacity: 0.14;
}

.sao-st-core {
  position: absolute;
  left: ${WORLD_OFFSET_X}px;
  top: ${WORLD_OFFSET_Y}px;
  transform: translate(-50%, -50%);
  width: 132px;
  height: 132px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(56, 189, 248, 0.34), rgba(15, 23, 42, 0.92));
  border: 2px solid #38bdf8;
  box-shadow: 0 0 28px rgba(56, 189, 248, 0.45), inset 0 0 18px rgba(56, 189, 248, 0.25);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  pointer-events: none;
}

.sao-st-core-title {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1.4px;
  color: #e0f2fe;
  line-height: 1.25;
}

.sao-st-core-sub {
  font-size: 9px;
  letter-spacing: 1.2px;
  color: #7dd3fc;
  margin-top: 3px;
}

.sao-st-quadrant-label {
  position: absolute;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 3px;
  text-transform: uppercase;
  opacity: 0.42;
  pointer-events: none;
  white-space: nowrap;
}

.sao-st-node {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 118px;
  padding: 8px 7px 7px;
  border-radius: 8px;
  background: linear-gradient(145deg, rgba(15, 23, 42, 0.94), rgba(9, 14, 28, 0.96));
  border: 2px solid rgba(100, 116, 139, 0.55);
  color: #cbd5e1;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 4px;
  transition: transform 120ms ease, border-color 140ms ease, box-shadow 140ms ease, opacity 140ms ease;
}

.sao-st-node:hover {
  transform: translate(-50%, -50%) scale(1.07);
  z-index: 6;
}

.sao-st-node.keystone {
  width: 132px;
  border-width: 2.5px;
  border-radius: 12px;
}

.sao-st-node.available {
  border-color: var(--node-color, #38bdf8);
  box-shadow: 0 0 14px rgba(56, 189, 248, 0.32), inset 0 0 10px rgba(56, 189, 248, 0.12);
  color: #f8fafc;
}

.sao-st-node.unlocked {
  background: linear-gradient(145deg, rgba(14, 42, 74, 0.96), rgba(10, 24, 48, 0.96));
  border-color: #38bdf8;
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.55), inset 0 0 12px rgba(56, 189, 248, 0.25);
  color: #f8fafc;
}

.sao-st-node.unlocked.keystone {
  border-color: #facc15;
  box-shadow: 0 0 22px rgba(250, 204, 21, 0.65), inset 0 0 14px rgba(250, 204, 21, 0.24);
}

.sao-st-node.highlighted {
  border-color: #facc15;
  box-shadow: 0 0 20px rgba(250, 204, 21, 0.72);
  z-index: 5;
}

.sao-st-node.selected {
  border-color: #ffffff;
  box-shadow: 0 0 24px rgba(56, 189, 248, 0.9), 0 0 0 2px rgba(250, 204, 21, 0.85);
  z-index: 7;
}

.sao-st-node.dimmed {
  opacity: 0.2;
}

.sao-st-node-icon {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 800;
  background: rgba(15, 23, 42, 0.9);
  border: 1.5px solid var(--node-color, #38bdf8);
  color: var(--node-color, #38bdf8);
}

.sao-st-node.unlocked .sao-st-node-icon {
  background: var(--node-color, #38bdf8);
  color: #070b14;
}

.sao-st-node-name {
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
  max-width: 108px;
}

.sao-st-node-meta {
  display: flex;
  gap: 5px;
  align-items: center;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: #94a3b8;
}

.sao-st-node.unlocked .sao-st-node-meta {
  color: #7dd3fc;
}

.sao-st-sidebar {
  width: 340px;
  max-width: 38vw;
  background: linear-gradient(180deg, rgba(10, 18, 38, 0.96), rgba(7, 12, 26, 0.98));
  border-left: 1px solid rgba(56, 189, 248, 0.45);
  padding: 18px 18px 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
  overflow-y: auto;
}

.sao-st-detail-header {
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
  padding-bottom: 12px;
}

.sao-st-detail-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.sao-st-tag {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.9px;
  padding: 2px 7px;
  border-radius: 3px;
  text-transform: uppercase;
  border: 1px solid rgba(56, 189, 248, 0.5);
  background: rgba(56, 189, 248, 0.14);
  color: #e0f2fe;
}

.sao-st-detail-name {
  font-size: 20px;
  font-weight: 800;
  color: #f8fafc;
  line-height: 1.2;
}

.sao-st-detail-cost-row {
  display: flex;
  gap: 10px;
  margin-top: 8px;
  font-size: 12px;
  font-weight: 700;
  color: #fef08a;
}

.sao-st-detail-section {
  margin-top: 12px;
}

.sao-st-section-title {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 1.5px;
  color: #7dd3fc;
  text-transform: uppercase;
  margin-bottom: 6px;
}

.sao-st-detail-desc {
  font-size: 13px;
  line-height: 1.5;
  color: #e2e8f0;
}

.sao-st-mod-list,
.sao-st-prereq-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.sao-st-mod-item {
  font-size: 12px;
  color: #bae6fd;
  background: rgba(15, 23, 42, 0.72);
  border-left: 3px solid #38bdf8;
  padding: 5px 8px;
}

.sao-st-prereq-item {
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  padding: 5px 8px;
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  transition: background 120ms ease;
}

.sao-st-prereq-item.met {
  background: rgba(34, 197, 94, 0.14);
  border: 1px solid rgba(34, 197, 94, 0.45);
  color: #86efac;
}

.sao-st-prereq-item.missing {
  background: rgba(239, 68, 68, 0.14);
  border: 1px solid rgba(239, 68, 68, 0.45);
  color: #fca5a5;
}

.sao-st-prereq-item:hover {
  filter: brightness(1.15);
}

.sao-st-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
}

.sao-st-unlock-btn {
  cursor: pointer;
  padding: 11px 14px;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  border: 1px solid #38bdf8;
  background: linear-gradient(90deg, rgba(14, 165, 233, 0.35), rgba(56, 189, 248, 0.25));
  color: #f8fafc;
  border-radius: 4px;
  transition: all 130ms ease;
}

.sao-st-unlock-btn:hover:not(:disabled) {
  background: linear-gradient(90deg, rgba(56, 189, 248, 0.52), rgba(34, 211, 238, 0.42));
  box-shadow: 0 0 18px rgba(56, 189, 248, 0.55);
}

.sao-st-unlock-btn:disabled {
  cursor: not-allowed;
  opacity: 0.48;
  border-color: rgba(148, 163, 184, 0.4);
  background: rgba(30, 41, 59, 0.65);
  color: #94a3b8;
}

.sao-st-unlock-btn.unlocked-state {
  border-color: rgba(34, 197, 94, 0.65);
  background: rgba(34, 197, 94, 0.18);
  color: #86efac;
  opacity: 0.9;
}

.sao-st-reset-btn {
  cursor: pointer;
  padding: 8px 12px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1.2px;
  text-transform: uppercase;
  border: 1px solid rgba(250, 204, 21, 0.55);
  background: rgba(250, 204, 21, 0.12);
  color: #fef08a;
  border-radius: 4px;
  transition: all 120ms ease;
}

.sao-st-reset-btn:hover {
  background: rgba(250, 204, 21, 0.24);
  box-shadow: 0 0 12px rgba(250, 204, 21, 0.35);
}

.sao-st-status-hint {
  font-size: 11px;
  color: #fca5a5;
  min-height: 15px;
  text-align: center;
}

.sao-st-viewport-hint {
  position: absolute;
  left: 14px;
  bottom: 12px;
  font-size: 11px;
  color: #94a3b8;
  background: rgba(7, 11, 20, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.24);
  padding: 5px 10px;
  border-radius: 4px;
  pointer-events: none;
}
`;

export class SkillTreeOverlay {
  private mounted = false;
  private openState = false;
  private container: HTMLDivElement | null = null;
  private viewportEl: HTMLDivElement | null = null;
  private worldEl: HTMLDivElement | null = null;
  private searchInputEl: HTMLInputElement | null = null;
  private zoomLabelEl: HTMLSpanElement | null = null;
  private pointsPillEl: HTMLDivElement | null = null;
  private unlockedPillEl: HTMLDivElement | null = null;
  private bonusesSummaryEl: HTMLDivElement | null = null;
  private sidebarContentEl: HTMLDivElement | null = null;
  private unlockBtnEl: HTMLButtonElement | null = null;
  private statusHintEl: HTMLDivElement | null = null;

  private nodeElements = new Map<string, HTMLButtonElement>();
  private edgeElements: Array<{ from: string; to: string; line: SVGLineElement; isRootLink?: boolean }> = [];

  private zoom = 0.76;
  private panX = 0;
  private panY = 0;
  private isPanning = false;
  private panStartX = 0;
  private panStartY = 0;
  private panOriginX = 0;
  private panOriginY = 0;

  private searchQuery = '';
  private activeBranch: SkillBranch | 'all' = 'all';
  private selectedNodeId: string | null = 'skill-slant';
  private hoveredNodeId: string | null = null;

  private unsubscribers: Array<() => void> = [];
  private keydownHandler: ((ev: KeyboardEvent) => void) | null = null;

  isOpen(): boolean {
    return this.openState;
  }

  ensureMounted(): void {
    if (this.mounted && this.container && document.body.contains(this.container)) {
      return;
    }

    this.ensureStyles();
    const root = document.getElementById('hud-root') ?? document.body;

    const existing = root.querySelector('.sao-st-overlay');
    if (existing) {
      existing.remove();
    }

    const overlay = document.createElement('div');
    overlay.className = 'sao-st-overlay';
    overlay.innerHTML = `
      <div class="sao-st-header">
        <div class="sao-st-title-block">
          <span class="sao-st-kicker">AETHELGARD • SISTEMA DE EVOLUÇÃO VRMMO</span>
          <span class="sao-st-title">ÁRVORE DE HABILIDADES</span>
        </div>
        <div class="sao-st-header-stats">
          <div class="sao-st-pill sao-st-pill-points" data-role="points-pill">PONTOS: 6</div>
          <div class="sao-st-pill" data-role="unlocked-pill">NÓS: 2 / 48</div>
          <div class="sao-st-pill-bonuses" data-role="bonuses-summary"></div>
        </div>
        <button type="button" class="sao-st-close-btn" data-action="close">FECHAR [T / ESC]</button>
      </div>

      <div class="sao-st-toolbar">
        <div class="sao-st-search-wrap">
          <input
            type="text"
            class="sao-st-search"
            data-role="search-input"
            placeholder="Buscar habilidade, efeito ou arma..."
          />
        </div>
        <div class="sao-st-filters" data-role="branch-filters">
          <button type="button" class="sao-st-filter-btn active" data-branch="all">Todos (48)</button>
          <button type="button" class="sao-st-filter-btn" data-branch="weapon_mastery">⚔ Maestria de Armas</button>
          <button type="button" class="sao-st-filter-btn" data-branch="combat_arts">✦ Artes de Combate</button>
          <button type="button" class="sao-st-filter-btn" data-branch="survival_exploration">◈ Sobrevivência</button>
          <button type="button" class="sao-st-filter-btn" data-branch="passives_synergies">❖ Passivas</button>
        </div>
        <div class="sao-st-zoom-controls">
          <button type="button" class="sao-st-zoom-btn" data-action="zoom-out">−</button>
          <span class="sao-st-zoom-label" data-role="zoom-label">76%</span>
          <button type="button" class="sao-st-zoom-btn" data-action="zoom-in">+</button>
          <button type="button" class="sao-st-zoom-btn" data-action="center">Centralizar</button>
        </div>
      </div>

      <div class="sao-st-body">
        <div class="sao-st-viewport" data-role="viewport">
          <div class="sao-st-world" data-role="world"></div>
          <div class="sao-st-viewport-hint">
            Arraste com o mouse para mover • Roda do mouse para zoom • Passe o mouse ou clique em um nó para destacar a cadeia de pré-requisitos
          </div>
        </div>

        <aside class="sao-st-sidebar">
          <div data-role="sidebar-content"></div>
          <div class="sao-st-actions">
            <div class="sao-st-status-hint" data-role="status-hint"></div>
            <button type="button" class="sao-st-unlock-btn" data-action="unlock">DESBLOQUEAR</button>
            <button type="button" class="sao-st-reset-btn" data-action="reset">RESETAR PONTOS</button>
          </div>
        </aside>
      </div>
    `;

    root.appendChild(overlay);
    this.container = overlay;
    this.viewportEl = overlay.querySelector('[data-role="viewport"]');
    this.worldEl = overlay.querySelector('[data-role="world"]');
    this.searchInputEl = overlay.querySelector('[data-role="search-input"]');
    this.zoomLabelEl = overlay.querySelector('[data-role="zoom-label"]');
    this.pointsPillEl = overlay.querySelector('[data-role="points-pill"]');
    this.unlockedPillEl = overlay.querySelector('[data-role="unlocked-pill"]');
    this.bonusesSummaryEl = overlay.querySelector('[data-role="bonuses-summary"]');
    this.sidebarContentEl = overlay.querySelector('[data-role="sidebar-content"]');
    this.unlockBtnEl = overlay.querySelector('[data-action="unlock"]');
    this.statusHintEl = overlay.querySelector('[data-role="status-hint"]');

    this.buildGraphDom();
    this.bindUiEvents();

    if (!this.mounted) {
      this.unsubscribers.push(
        eventBus.on('ui:toggle-skill-tree', ({ open }) => {
          if (open === undefined) {
            this.toggle();
          } else if (open) {
            this.open();
          } else {
            this.close();
          }
        }),
        eventBus.on('build:changed', () => {
          this.refreshVisualState();
        })
      );

      this.keydownHandler = (ev: KeyboardEvent): void => {
        if (!this.openState) return;
        if (ev.key === 'Escape') {
          ev.preventDefault();
          this.close();
          return;
        }
        const target = ev.target as HTMLElement | null;
        const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
        if (!isTyping && (ev.key === 't' || ev.key === 'T')) {
          ev.preventDefault();
          this.close();
        }
      };
      window.addEventListener('keydown', this.keydownHandler);
    }

    this.mounted = true;
    this.refreshVisualState();
  }

  open(): void {
    this.ensureMounted();
    if (!this.container) return;
    this.openState = true;
    this.container.classList.add('open');
    this.centerCamera();
    this.refreshVisualState();
  }

  close(): void {
    if (!this.container) return;
    this.openState = false;
    this.container.classList.remove('open');
  }

  toggle(): void {
    if (this.openState) {
      this.close();
    } else {
      this.open();
    }
  }

  private ensureStyles(): void {
    if (document.getElementById(OVERLAY_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = OVERLAY_STYLE_ID;
    style.textContent = OVERLAY_CSS;
    document.head.appendChild(style);
  }

  private buildGraphDom(): void {
    if (!this.worldEl) return;
    this.worldEl.innerHTML = '';
    this.nodeElements.clear();
    this.edgeElements = [];

    const engine = playerBuildStore.getEngine();
    const nodes = engine.getAllNodes();
    const edges = engine.getEdges();

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'sao-st-edges-svg');
    svg.setAttribute('viewBox', `0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`);
    this.worldEl.appendChild(svg);

    // Linhas sutis do núcleo central para os nós raízes
    for (const node of nodes) {
      if (node.prerequisites.length === 0) {
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', `${WORLD_OFFSET_X}`);
        line.setAttribute('y1', `${WORLD_OFFSET_Y}`);
        line.setAttribute('x2', `${WORLD_OFFSET_X + node.position.x}`);
        line.setAttribute('y2', `${WORLD_OFFSET_Y + node.position.y}`);
        line.setAttribute('class', 'sao-st-edge root-link');
        svg.appendChild(line);
        this.edgeElements.push({ from: '__core__', to: node.id, line, isRootLink: true });
      }
    }

    // Arestas reais de pré-requisitos
    for (const edge of edges) {
      const fromNode = engine.getNode(edge.from);
      const toNode = engine.getNode(edge.to);
      if (!fromNode || !toNode) continue;

      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', `${WORLD_OFFSET_X + fromNode.position.x}`);
      line.setAttribute('y1', `${WORLD_OFFSET_Y + fromNode.position.y}`);
      line.setAttribute('x2', `${WORLD_OFFSET_X + toNode.position.x}`);
      line.setAttribute('y2', `${WORLD_OFFSET_Y + toNode.position.y}`);
      line.setAttribute('class', 'sao-st-edge');
      svg.appendChild(line);
      this.edgeElements.push({ from: edge.from, to: edge.to, line });
    }

    // Rótulos de quadrantes
    const quadrantLabels: Array<{ text: string; x: number; y: number; color: string }> = [
      { text: '⚔ MAESTRIA DE ARMAS', x: -560, y: -740, color: '#38bdf8' },
      { text: '✦ ARTES DE COMBATE', x: 460, y: -740, color: '#facc15' },
      { text: '◈ SOBREVIVÊNCIA & EXPLORAÇÃO', x: -640, y: 650, color: '#34d399' },
      { text: '❖ PASSIVAS & SINERGIAS', x: 420, y: 650, color: '#f43f5e' },
    ];
    for (const ql of quadrantLabels) {
      const el = document.createElement('div');
      el.className = 'sao-st-quadrant-label';
      el.textContent = ql.text;
      el.style.left = `${WORLD_OFFSET_X + ql.x}px`;
      el.style.top = `${WORLD_OFFSET_Y + ql.y}px`;
      el.style.color = ql.color;
      this.worldEl.appendChild(el);
    }

    // Núcleo central decorativo
    const coreEl = document.createElement('div');
    coreEl.className = 'sao-st-core';
    coreEl.innerHTML = `
      <div class="sao-st-core-title">DESPERTAR<br/>DA LÂMINA</div>
      <div class="sao-st-core-sub">NÚCLEO • NV. 1</div>
    `;
    this.worldEl.appendChild(coreEl);

    // Nós do grafo
    for (const node of nodes) {
      const meta = BRANCH_META[node.branch];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sao-st-node${node.type === 'keystone' ? ' keystone' : ''}`;
      btn.dataset.nodeId = node.id;
      btn.style.left = `${WORLD_OFFSET_X + node.position.x}px`;
      btn.style.top = `${WORLD_OFFSET_Y + node.position.y}px`;
      btn.style.setProperty('--node-color', meta.color);

      const typeTag = node.type === 'keystone' ? 'KEY' : node.type === 'active' ? 'ATIVA' : `${node.cost} PT`;
      btn.innerHTML = `
        <div class="sao-st-node-icon">${meta.symbol}</div>
        <div class="sao-st-node-name">${node.name}</div>
        <div class="sao-st-node-meta">
          <span>${typeTag}</span>
          <span>• ${node.cost}P</span>
        </div>
      `;

      btn.addEventListener('mouseenter', () => {
        this.hoveredNodeId = node.id;
        this.refreshHighlightClasses();
      });
      btn.addEventListener('mouseleave', () => {
        if (this.hoveredNodeId === node.id) {
          this.hoveredNodeId = null;
          this.refreshHighlightClasses();
        }
      });
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.selectedNodeId = node.id;
        this.refreshVisualState();
      });
      btn.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        this.selectedNodeId = node.id;
        this.handleUnlockSelected();
      });

      this.worldEl.appendChild(btn);
      this.nodeElements.set(node.id, btn);
    }
  }

  private bindUiEvents(): void {
    if (!this.container || !this.viewportEl) return;

    this.container.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.close();
    });

    this.container.querySelector('[data-action="zoom-in"]')?.addEventListener('click', () => {
      this.adjustZoom(0.14);
    });
    this.container.querySelector('[data-action="zoom-out"]')?.addEventListener('click', () => {
      this.adjustZoom(-0.14);
    });
    this.container.querySelector('[data-action="center"]')?.addEventListener('click', () => {
      this.centerCamera();
    });

    this.unlockBtnEl?.addEventListener('click', () => {
      this.handleUnlockSelected();
    });

    this.container.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      playerBuildStore.reset();
      eventBus.emit('ui:notification', {
        message: 'Pontos de habilidade resetados!',
        tone: 'info',
      });
    });

    this.searchInputEl?.addEventListener('input', () => {
      this.searchQuery = this.searchInputEl?.value ?? '';
      this.refreshVisualState();
    });

    const filterButtons = this.container.querySelectorAll<HTMLButtonElement>('.sao-st-filter-btn');
    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const branch = (btn.dataset.branch ?? 'all') as SkillBranch | 'all';
        this.activeBranch = branch;
        filterButtons.forEach((b) => b.classList.toggle('active', b === btn));
        this.refreshVisualState();
      });
    });

    // Zoom com roda do mouse
    this.viewportEl.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const delta = ev.deltaY < 0 ? 0.1 : -0.1;
        this.adjustZoom(delta, ev.clientX, ev.clientY);
      },
      { passive: false }
    );

    // Pan com arraste do botão esquerdo
    this.viewportEl.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0) return;
      const target = ev.target as HTMLElement | null;
      if (target && target.closest('.sao-st-node')) return;

      this.isPanning = true;
      this.panStartX = ev.clientX;
      this.panStartY = ev.clientY;
      this.panOriginX = this.panX;
      this.panOriginY = this.panY;
      this.viewportEl?.classList.add('panning');
    });

    window.addEventListener('mousemove', (ev) => {
      if (!this.isPanning) return;
      this.panX = this.panOriginX + (ev.clientX - this.panStartX);
      this.panY = this.panOriginY + (ev.clientY - this.panStartY);
      this.applyCameraTransform();
    });

    window.addEventListener('mouseup', () => {
      if (!this.isPanning) return;
      this.isPanning = false;
      this.viewportEl?.classList.remove('panning');
    });
  }

  private adjustZoom(delta: number, clientX?: number, clientY?: number): void {
    const oldZoom = this.zoom;
    const nextZoom = Math.max(0.42, Math.min(1.55, Number((oldZoom + delta).toFixed(2))));
    if (nextZoom === oldZoom) return;

    if (this.viewportEl) {
      const rect = this.viewportEl.getBoundingClientRect();
      const focalX = clientX !== undefined ? clientX - rect.left : rect.width / 2;
      const focalY = clientY !== undefined ? clientY - rect.top : rect.height / 2;

      const worldX = (focalX - this.panX) / oldZoom;
      const worldY = (focalY - this.panY) / oldZoom;
      this.panX = focalX - worldX * nextZoom;
      this.panY = focalY - worldY * nextZoom;
    }

    this.zoom = nextZoom;
    this.applyCameraTransform();
  }

  private centerCamera(focusNode?: SkillNode): void {
    if (!this.viewportEl) return;
    const rect = this.viewportEl.getBoundingClientRect();
    const targetWorldX = WORLD_OFFSET_X + (focusNode ? focusNode.position.x : 0);
    const targetWorldY = WORLD_OFFSET_Y + (focusNode ? focusNode.position.y : -40);
    if (!focusNode) {
      this.zoom = 0.72;
    }
    this.panX = rect.width / 2 - targetWorldX * this.zoom;
    this.panY = rect.height / 2 - targetWorldY * this.zoom;
    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    if (this.worldEl) {
      this.worldEl.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    }
    if (this.zoomLabelEl) {
      this.zoomLabelEl.textContent = `${Math.round(this.zoom * 100)}%`;
    }
  }

  private handleUnlockSelected(): void {
    if (!this.selectedNodeId) return;
    const res = playerBuildStore.unlock(this.selectedNodeId);
    if (res.success) {
      const node = playerBuildStore.getEngine().getNode(this.selectedNodeId);
      eventBus.emit('ui:notification', {
        message: `Habilidade desbloqueada: ${node?.name ?? this.selectedNodeId}`,
        tone: 'loot',
      });
    } else if (this.statusHintEl && res.reason) {
      this.statusHintEl.textContent = res.reason;
    }
    this.refreshVisualState();
  }

  private refreshVisualState(): void {
    const engine = playerBuildStore.getEngine();
    const state = playerBuildStore.getState();
    const bonuses = playerBuildStore.getBonuses();
    const unlockedSet = new Set(state.unlockedIds);
    const matchedSet = engine.searchAndFilter(this.searchQuery, this.activeBranch);

    // Header
    if (this.pointsPillEl) {
      this.pointsPillEl.textContent = `PONTOS DISPONÍVEIS: ${state.availablePoints}`;
    }
    if (this.unlockedPillEl) {
      this.unlockedPillEl.textContent = `NÓS: ${state.unlockedIds.length} / ${engine.getAllNodes().length}`;
    }
    this.renderBonusesSummary(bonuses);

    // Nós
    for (const node of engine.getAllNodes()) {
      const el = this.nodeElements.get(node.id);
      if (!el) continue;

      const isUnlocked = unlockedSet.has(node.id);
      const canUnlock = !isUnlocked && engine.canUnlock(node.id, unlockedSet, state.availablePoints).ok;
      const isMatched = matchedSet.has(node.id);

      el.classList.toggle('unlocked', isUnlocked);
      el.classList.toggle('available', canUnlock);
      el.classList.toggle('dimmed', !isMatched);
      el.classList.toggle('selected', this.selectedNodeId === node.id);
    }

    this.refreshHighlightClasses();
    this.renderSidebar();
  }

  private refreshHighlightClasses(): void {
    const engine = playerBuildStore.getEngine();
    const state = playerBuildStore.getState();
    const unlockedSet = new Set(state.unlockedIds);
    const matchedSet = engine.searchAndFilter(this.searchQuery, this.activeBranch);

    const focusId = this.hoveredNodeId ?? this.selectedNodeId;
    const chain = focusId ? engine.getPrerequisiteChain(focusId) : new Set<string>();
    if (focusId) {
      chain.add(focusId);
    }

    for (const [nodeId, el] of this.nodeElements) {
      const inChain = focusId !== null && chain.has(nodeId);
      el.classList.toggle('highlighted', inChain);
    }

    for (const edge of this.edgeElements) {
      if (edge.isRootLink) {
        const toMatched = matchedSet.has(edge.to);
        const toUnlocked = unlockedSet.has(edge.to);
        const inChain = focusId !== null && chain.has(edge.to);
        edge.line.classList.toggle('unlocked', toUnlocked);
        edge.line.classList.toggle('highlighted', inChain);
        edge.line.classList.toggle('dimmed', !toMatched && !inChain);
        continue;
      }

      const bothUnlocked = unlockedSet.has(edge.from) && unlockedSet.has(edge.to);
      const inChain = focusId !== null && chain.has(edge.from) && chain.has(edge.to);
      const eitherMatched = matchedSet.has(edge.from) || matchedSet.has(edge.to);

      edge.line.classList.toggle('unlocked', bothUnlocked);
      edge.line.classList.toggle('highlighted', inChain);
      edge.line.classList.toggle('dimmed', !eitherMatched && !inChain);
    }
  }

  private renderBonusesSummary(bonuses: AggregatedSkillBonuses): void {
    if (!this.bonusesSummaryEl) return;

    const tags: string[] = [];
    if (bonuses.atkPercent > 0) tags.push(`+${Math.round(bonuses.atkPercent * 100)}% ATK`);
    if (bonuses.defPercent > 0) tags.push(`+${Math.round(bonuses.defPercent * 100)}% DEF`);
    if (bonuses.critRateBonus > 0) tags.push(`+${Math.round(bonuses.critRateBonus * 100)}% CRIT`);
    if (bonuses.maxHpFlat > 0) tags.push(`+${bonuses.maxHpFlat} HP`);
    if (bonuses.skillDamagePercent > 0) tags.push(`+${Math.round(bonuses.skillDamagePercent * 100)}% SKILL`);
    if (bonuses.poiseDamagePercent > 0) tags.push(`+${Math.round(bonuses.poiseDamagePercent * 100)}% POISE`);
    if (bonuses.bleedOnCrit) tags.push('SANGRAMENTO');
    if (bonuses.skillConnectEnabled) tags.push('SKILL CONNECT');
    if (bonuses.dualBladesEnabled) tags.push('DUAL BLADES');

    if (tags.length === 0) {
      this.bonusesSummaryEl.innerHTML = `<span class="sao-st-bonus-tag">Build Inicial</span>`;
      return;
    }

    this.bonusesSummaryEl.innerHTML = tags
      .slice(0, 6)
      .map((t) => `<span class="sao-st-bonus-tag">${t}</span>`)
      .join('');
  }

  private renderSidebar(): void {
    if (!this.sidebarContentEl || !this.unlockBtnEl || !this.statusHintEl) return;

    const engine = playerBuildStore.getEngine();
    const state = playerBuildStore.getState();
    const unlockedSet = new Set(state.unlockedIds);

    const node = this.selectedNodeId ? engine.getNode(this.selectedNodeId) : undefined;
    if (!node) {
      this.sidebarContentEl.innerHTML = `<p class="sao-st-detail-desc">Selecione um nó no grafo para ver detalhes.</p>`;
      this.unlockBtnEl.disabled = true;
      this.unlockBtnEl.textContent = 'DESBLOQUEAR';
      this.statusHintEl.textContent = '';
      return;
    }

    const branchMeta = BRANCH_META[node.branch];
    const isUnlocked = unlockedSet.has(node.id);
    const check = engine.canUnlock(node.id, unlockedSet, state.availablePoints);

    const activeStatsHtml =
      node.spCost !== undefined
        ? `<span>SP: ${node.spCost}</span><span>• CD: ${((node.cooldownMs ?? 0) / 1000).toFixed(1)}s</span>`
        : '';

    const prereqsHtml =
      node.prerequisites.length === 0
        ? `<div class="sao-st-detail-desc" style="color:#86efac;">Nenhum (Nó Raiz)</div>`
        : `<ul class="sao-st-prereq-list">${node.prerequisites
            .map((pid) => {
              const pNode = engine.getNode(pid);
              const met = unlockedSet.has(pid);
              return `<li class="sao-st-prereq-item ${met ? 'met' : 'missing'}" data-focus-node="${pid}">
                <span>${pNode ? pNode.name : pid}</span>
                <span>${met ? '✓ CUMPRIDO' : '✕ PENDENTE'}</span>
              </li>`;
            })
            .join('')}</ul>`;

    const modsHtml =
      node.modifiers.length === 0
        ? ''
        : `<div class="sao-st-detail-section">
            <div class="sao-st-section-title">Modificadores de Combate</div>
            <ul class="sao-st-mod-list">
              ${node.modifiers
                .map((m) => {
                  const lbl = MODIFIER_LABELS[m.stat] ?? m.stat;
                  let valStr = '';
                  if (m.mode === 'percent') {
                    valStr = `+${Math.round(m.value * 100)}%`;
                  } else if (m.mode === 'special') {
                    valStr = m.value === 1 ? 'ATIVADO' : `${m.value}x`;
                  } else if (m.stat.includes('Rate') || m.stat.includes('Mult') || m.stat.includes('Mitigation')) {
                    valStr = `+${Math.round(m.value * 100)}%`;
                  } else if (m.stat.endsWith('Ms')) {
                    valStr = `+${m.value}ms`;
                  } else {
                    valStr = `+${m.value}`;
                  }
                  const cond = m.condition ? ` (${m.condition})` : '';
                  return `<li class="sao-st-mod-item"><b>${valStr}</b> ${lbl}${cond}</li>`;
                })
                .join('')}
            </ul>
          </div>`;

    this.sidebarContentEl.innerHTML = `
      <div class="sao-st-detail-header">
        <div class="sao-st-detail-badges">
          <span class="sao-st-tag" style="border-color:${branchMeta.color};color:${branchMeta.color}">${branchMeta.symbol} ${branchMeta.label}</span>
          <span class="sao-st-tag">${TYPE_LABEL[node.type]}</span>
        </div>
        <div class="sao-st-detail-name">${node.name}</div>
        <div class="sao-st-detail-cost-row">
          <span>CUSTO: ${node.cost} ${node.cost === 1 ? 'PONTO' : 'PONTOS'}</span>
          ${activeStatsHtml}
        </div>
      </div>

      <div class="sao-st-detail-section">
        <div class="sao-st-section-title">Descrição</div>
        <p class="sao-st-detail-desc">${node.description}</p>
      </div>

      ${modsHtml}

      <div class="sao-st-detail-section">
        <div class="sao-st-section-title">Pré-requisitos</div>
        ${prereqsHtml}
      </div>
    `;

    // Permitir clicar nos pré-requisitos para focar no grafo
    this.sidebarContentEl.querySelectorAll<HTMLElement>('[data-focus-node]').forEach((item) => {
      item.addEventListener('click', () => {
        const targetId = item.dataset.focusNode;
        if (!targetId) return;
        const targetNode = engine.getNode(targetId);
        if (targetNode) {
          this.selectedNodeId = targetNode.id;
          this.centerCamera(targetNode);
          this.refreshVisualState();
        }
      });
    });

    this.unlockBtnEl.classList.toggle('unlocked-state', isUnlocked);
    if (isUnlocked) {
      this.unlockBtnEl.disabled = true;
      this.unlockBtnEl.textContent = '✓ DESBLOQUEADA';
      this.statusHintEl.textContent = '';
    } else if (check.ok) {
      this.unlockBtnEl.disabled = false;
      this.unlockBtnEl.textContent = `DESBLOQUEAR (${node.cost} PT${node.cost > 1 ? 'S' : ''})`;
      this.statusHintEl.textContent = '';
    } else {
      this.unlockBtnEl.disabled = true;
      this.unlockBtnEl.textContent = 'BLOQUEADA';
      this.statusHintEl.textContent = check.reason ?? '';
    }
  }

  destroy(): void {
    if (this.keydownHandler) {
      window.removeEventListener('keydown', this.keydownHandler);
      this.keydownHandler = null;
    }
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.mounted = false;
    this.openState = false;
  }
}

export const skillTreeOverlay = new SkillTreeOverlay();
