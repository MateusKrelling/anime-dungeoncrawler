import { eventBus } from '@/game/events/EventBus';

const BOSS_HUD_STYLE_ID = 'aethelgard-boss-hud-styles';

export type BossHudAction = 'retry' | 'valbanna' | 'title';

export interface BossHudStatePayload {
  name: string;
  title: string;
  floor: number;
  hp: number;
  maxHp: number;
  barHpValue: number;
  totalBars: number;
  currentPhase: 1 | 2 | 3;
  activeBarColor: string;
  nextBarColor: string | null;
  poise: number;
  maxPoise: number;
  statusTag: 'none' | 'exposed' | 'staggered' | 'guarding' | 'invulnerable';
}

export interface BossVictoryPayload {
  bossName: string;
  bossTitle: string;
  lastAttackBonusName: string;
  lastAttackBonusStats: string;
  skillPointsAwarded: number;
  colReward: number;
  expReward: number;
  elapsedMs: number;
  parriesLanded: number;
  maxCombo: number;
  pillarsBroken: number;
}

export interface BossDefeatPayload {
  bossName: string;
  phaseReached: number;
  bossRemainingHp: number;
  bossMaxHp: number;
  elapsedMs: number;
  parriesLanded: number;
}

const PHASE_LABELS: Record<1 | 2 | 3, string> = {
  1: 'FASE 1: ESCUDO DE COBALTO',
  2: 'FASE 2: LÂMINA NODACHI',
  3: 'FASE 3: FÚRIA CARMESIM',
};

const BOSS_HUD_CSS = `
.sao-boss-root {
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  color: #f8fafc;
  z-index: 25;
}

/* --- Barra Empilhada de Chefe no Topo --- */
.sao-boss-bar-wrap {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  width: min(530px, calc(100% - 560px));
  min-width: 360px;
  background: linear-gradient(180deg, rgba(8, 15, 32, 0.9), rgba(15, 23, 42, 0.78));
  border: 1px solid rgba(56, 189, 248, 0.55);
  border-top: 2px solid #38bdf8;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65), inset 0 0 20px rgba(56, 189, 248, 0.12);
  padding: 10px 16px 11px;
  clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 100%, 0 100%);
  backdrop-filter: blur(6px);
  opacity: 0;
  transition: opacity 280ms ease;
}

.sao-boss-bar-wrap.visible {
  opacity: 1;
}

.sao-boss-bar-wrap.phase-2 {
  border-color: rgba(234, 179, 8, 0.72);
  border-top-color: #facc15;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65), inset 0 0 22px rgba(234, 179, 8, 0.16);
}

.sao-boss-bar-wrap.phase-3 {
  border-color: rgba(239, 68, 68, 0.85);
  border-top-color: #ef4444;
  box-shadow: 0 10px 34px rgba(127, 29, 29, 0.55), inset 0 0 24px rgba(239, 68, 68, 0.22);
}

.sao-boss-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 10px;
  margin-bottom: 6px;
}

.sao-boss-identity {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.sao-boss-name-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.sao-boss-name {
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 2px;
  text-transform: uppercase;
  color: #f8fafc;
  text-shadow: 0 0 12px rgba(56, 189, 248, 0.65);
}

.sao-boss-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 1px;
  color: #94a3b8;
  text-transform: uppercase;
}

.sao-boss-badges {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sao-boss-phase-badge {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 1.1px;
  padding: 2px 8px;
  border-radius: 2px;
  text-transform: uppercase;
  background: rgba(34, 197, 94, 0.2);
  border: 1px solid rgba(34, 197, 94, 0.7);
  color: #86efac;
}

.sao-boss-phase-badge.phase-2 {
  background: rgba(234, 179, 8, 0.22);
  border-color: rgba(250, 204, 21, 0.8);
  color: #fef08a;
}

.sao-boss-phase-badge.phase-3 {
  background: rgba(239, 68, 68, 0.28);
  border-color: #ef4444;
  color: #fecaca;
  animation: sao-boss-pulse 0.6s infinite alternate;
}

.sao-boss-status-pill {
  display: none;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 1px;
  padding: 2px 7px;
  border-radius: 2px;
  text-transform: uppercase;
}

.sao-boss-status-pill.exposed {
  display: inline-block;
  background: rgba(34, 211, 238, 0.28);
  border: 1px solid #22d3ee;
  color: #cffafe;
  animation: sao-boss-pulse 0.45s infinite alternate;
}

.sao-boss-status-pill.staggered {
  display: inline-block;
  background: rgba(250, 204, 21, 0.25);
  border: 1px solid #facc15;
  color: #fef08a;
}

.sao-boss-status-pill.guarding {
  display: inline-block;
  background: rgba(59, 130, 246, 0.28);
  border: 1px solid #60a5fa;
  color: #dbeafe;
}

.sao-boss-status-pill.invulnerable {
  display: inline-block;
  background: rgba(148, 163, 184, 0.28);
  border: 1px solid #cbd5e1;
  color: #f8fafc;
}

.sao-boss-hp-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sao-boss-hp-track {
  position: relative;
  flex: 1;
  height: 18px;
  background: #0b1120;
  border: 1px solid rgba(226, 232, 240, 0.55);
  transform: skewX(-16deg);
  overflow: hidden;
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.8);
}

.sao-boss-hp-under {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0.78;
}

.sao-boss-hp-trail {
  position: absolute;
  inset: 0;
  width: 100%;
  background: rgba(255, 255, 255, 0.78);
  transition: width 360ms ease-out;
}

.sao-boss-hp-fill {
  position: relative;
  height: 100%;
  width: 100%;
  transition: width 85ms ease-out;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.35), 0 0 14px rgba(255, 255, 255, 0.2);
}

.sao-boss-hp-ticks {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    90deg,
    transparent,
    transparent calc(25% - 1px),
    rgba(2, 6, 23, 0.38) calc(25% - 1px),
    rgba(2, 6, 23, 0.38) 25%
  );
  pointer-events: none;
}

.sao-boss-bars-count {
  min-width: 44px;
  text-align: center;
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 0.5px;
  padding: 2px 8px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(248, 250, 252, 0.55);
  color: #f8fafc;
  transform: skewX(-12deg);
  box-shadow: 0 0 12px rgba(56, 189, 248, 0.3);
}

.sao-boss-sub-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 6px;
}

.sao-boss-poise-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1px;
  color: #cbd5e1;
  text-transform: uppercase;
  min-width: 56px;
}

.sao-boss-poise-track {
  flex: 1;
  height: 6px;
  background: rgba(15, 23, 42, 0.95);
  border: 1px solid rgba(148, 163, 184, 0.35);
  transform: skewX(-16deg);
  overflow: hidden;
}

.sao-boss-poise-fill {
  height: 100%;
  width: 100%;
  background: linear-gradient(90deg, #d97706, #fbbf24);
  transition: width 90ms ease-out, background 150ms ease;
}

.sao-boss-poise-fill.broken {
  background: linear-gradient(90deg, #0891b2, #22d3ee);
}

.sao-boss-hp-num {
  font-size: 11px;
  font-weight: 700;
  color: #cbd5e1;
  min-width: 96px;
  text-align: right;
}

/* --- Banner Dramático de Entrada & Transição de Fase --- */
.sao-boss-banner {
  position: absolute;
  top: 40%;
  left: 0;
  right: 0;
  transform: translateY(-50%) scaleY(0.1);
  opacity: 0;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 22px 32px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(8, 15, 32, 0.92) 18%,
    rgba(14, 116, 144, 0.45) 50%,
    rgba(8, 15, 32, 0.92) 82%,
    transparent 100%
  );
  border-top: 2px solid #38bdf8;
  border-bottom: 2px solid #facc15;
  box-shadow: 0 0 42px rgba(56, 189, 248, 0.35);
  transition: opacity 220ms ease, transform 280ms cubic-bezier(0.16, 1, 0.3, 1);
}

.sao-boss-banner.visible {
  opacity: 1;
  transform: translateY(-50%) scaleY(1);
}

.sao-boss-banner.tone-phase2 {
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(8, 15, 32, 0.94) 16%,
    rgba(29, 78, 216, 0.55) 50%,
    rgba(8, 15, 32, 0.94) 84%,
    transparent 100%
  );
  border-top-color: #60a5fa;
  border-bottom-color: #facc15;
  box-shadow: 0 0 48px rgba(59, 130, 246, 0.5);
}

.sao-boss-banner.tone-phase3 {
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(24, 6, 12, 0.95) 16%,
    rgba(185, 28, 28, 0.6) 50%,
    rgba(24, 6, 12, 0.95) 84%,
    transparent 100%
  );
  border-top-color: #ef4444;
  border-bottom-color: #fb923c;
  box-shadow: 0 0 54px rgba(239, 68, 68, 0.6);
}

.sao-boss-banner-kicker {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 4px;
  text-transform: uppercase;
  color: #fde047;
  margin-bottom: 6px;
}

.sao-boss-banner-title {
  font-size: 36px;
  font-weight: 900;
  letter-spacing: 5px;
  text-transform: uppercase;
  color: #f8fafc;
  text-shadow: 0 0 24px rgba(56, 189, 248, 0.85);
  text-align: center;
}

.sao-boss-banner.tone-phase3 .sao-boss-banner-title {
  text-shadow: 0 0 26px rgba(239, 68, 68, 0.95);
}

.sao-boss-banner-sub {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 2.5px;
  text-transform: uppercase;
  color: #bae6fd;
  margin-top: 6px;
  text-align: center;
}

/* --- Tela de Vitória & Derrota Cinematográfica --- */
.sao-boss-modal {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(2, 6, 23, 0.78);
  backdrop-filter: blur(6px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 280ms ease;
}

.sao-boss-modal.visible {
  opacity: 1;
  pointer-events: auto;
}

.sao-boss-modal-card {
  width: min(590px, 92vw);
  padding: 28px 34px 30px;
  background: linear-gradient(145deg, rgba(10, 18, 36, 0.96), rgba(15, 23, 42, 0.92));
  border: 1px solid rgba(250, 204, 21, 0.8);
  border-top: 4px solid #facc15;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.82), 0 0 42px rgba(250, 204, 21, 0.22);
  text-align: center;
}

.sao-boss-modal-card.defeat {
  border-color: rgba(239, 68, 68, 0.82);
  border-top-color: #ef4444;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.86), 0 0 42px rgba(239, 68, 68, 0.25);
}

.sao-boss-modal-kicker {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 3px;
  text-transform: uppercase;
  color: #38bdf8;
  margin-bottom: 6px;
}

.sao-boss-modal-card.defeat .sao-boss-modal-kicker {
  color: #fca5a5;
}

.sao-boss-modal-title {
  font-size: 30px;
  font-weight: 900;
  letter-spacing: 3px;
  text-transform: uppercase;
  color: #fef08a;
  text-shadow: 0 0 22px rgba(250, 204, 21, 0.72);
  margin-bottom: 16px;
}

.sao-boss-modal-card.defeat .sao-boss-modal-title {
  color: #f87171;
  text-shadow: 0 0 22px rgba(239, 68, 68, 0.75);
}

.sao-last-attack-box {
  margin: 0 auto 18px;
  padding: 14px 18px;
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.16), rgba(30, 41, 59, 0.86));
  border: 1px solid rgba(250, 204, 21, 0.85);
  border-left: 5px solid #facc15;
  text-align: left;
  box-shadow: inset 0 0 20px rgba(250, 204, 21, 0.14);
}

.sao-last-attack-label {
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 2px;
  text-transform: uppercase;
  color: #fde047;
  margin-bottom: 4px;
}

.sao-last-attack-item {
  font-size: 19px;
  font-weight: 900;
  color: #f8fafc;
  letter-spacing: 0.8px;
}

.sao-last-attack-stats {
  font-size: 12px;
  color: #cbd5e1;
  margin-top: 3px;
}

.sao-rewards-strip {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 18px;
}

.sao-reward-chip {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1px;
  padding: 6px 12px;
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid rgba(56, 189, 248, 0.65);
  color: #e0f2fe;
  text-transform: uppercase;
}

.sao-reward-chip.sp-bonus {
  background: rgba(250, 204, 21, 0.22);
  border-color: #facc15;
  color: #fef08a;
  box-shadow: 0 0 14px rgba(250, 204, 21, 0.32);
}

.sao-boss-stats-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-bottom: 22px;
  padding: 12px;
  background: rgba(2, 6, 23, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.25);
}

.sao-boss-stat-val {
  font-size: 20px;
  font-weight: 900;
  color: #38bdf8;
}

.sao-boss-stat-lbl {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.2px;
  color: #94a3b8;
  text-transform: uppercase;
  margin-top: 2px;
}

.sao-boss-modal-actions {
  display: flex;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
}

.sao-boss-btn {
  cursor: pointer;
  padding: 11px 22px;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  color: #f8fafc;
  background: linear-gradient(135deg, rgba(14, 165, 233, 0.38), rgba(15, 23, 42, 0.92));
  border: 1px solid #38bdf8;
  box-shadow: 0 4px 18px rgba(14, 165, 233, 0.28);
  transition: transform 110ms ease, box-shadow 130ms ease, background 130ms ease;
}

.sao-boss-btn:hover {
  background: linear-gradient(135deg, rgba(56, 189, 248, 0.58), rgba(15, 23, 42, 0.95));
  box-shadow: 0 0 22px rgba(56, 189, 248, 0.55);
  transform: translateY(-1px);
}

.sao-boss-btn.gold {
  background: linear-gradient(135deg, rgba(234, 179, 8, 0.38), rgba(15, 23, 42, 0.92));
  border-color: #facc15;
  color: #fef9c3;
  box-shadow: 0 4px 18px rgba(250, 204, 21, 0.25);
}

.sao-boss-btn.gold:hover {
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.55), rgba(15, 23, 42, 0.95));
  box-shadow: 0 0 24px rgba(250, 204, 21, 0.5);
}

.sao-boss-btn.secondary {
  background: rgba(30, 41, 59, 0.85);
  border-color: rgba(148, 163, 184, 0.55);
  color: #cbd5e1;
  box-shadow: none;
}

.sao-boss-btn.secondary:hover {
  border-color: #e2e8f0;
  color: #f8fafc;
}

@keyframes sao-boss-pulse {
  from {
    opacity: 0.72;
  }
  to {
    opacity: 1;
  }
}
`;

export class BossHud {
  private root: HTMLElement | null = null;
  private container: HTMLDivElement | null = null;

  private barWrapEl: HTMLDivElement | null = null;
  private nameEl: HTMLSpanElement | null = null;
  private titleEl: HTMLSpanElement | null = null;
  private phaseBadgeEl: HTMLSpanElement | null = null;
  private statusPillEl: HTMLSpanElement | null = null;
  private hpUnderEl: HTMLDivElement | null = null;
  private hpTrailEl: HTMLDivElement | null = null;
  private hpFillEl: HTMLDivElement | null = null;
  private barsCountEl: HTMLDivElement | null = null;
  private poiseFillEl: HTMLDivElement | null = null;
  private hpNumEl: HTMLDivElement | null = null;

  private bannerEl: HTMLDivElement | null = null;
  private bannerKickerEl: HTMLDivElement | null = null;
  private bannerTitleEl: HTMLDivElement | null = null;
  private bannerSubEl: HTMLDivElement | null = null;

  private modalEl: HTMLDivElement | null = null;
  private modalCardEl: HTMLDivElement | null = null;

  private bannerTimeoutId: number | null = null;
  private unsubscribers: Array<() => void> = [];
  private actionCallback: ((action: BossHudAction) => void) | null = null;
  private lastPhaseSeen = 1;

  onAction(callback: (action: BossHudAction) => void): void {
    this.actionCallback = callback;
  }

  mount(): void {
    this.ensureStyles();
    this.root = document.getElementById('hud-root');
    if (!this.root) return;

    const container = document.createElement('div');
    container.className = 'sao-boss-root';
    container.innerHTML = `
      <div class="sao-boss-bar-wrap" data-role="boss-bar-wrap">
        <div class="sao-boss-header">
          <div class="sao-boss-identity">
            <div class="sao-boss-name-row">
              <span class="sao-boss-name" data-role="boss-name">VARKUL</span>
              <span class="sao-boss-title" data-role="boss-title">O SENHOR KOBOLD DE COBALTO</span>
            </div>
          </div>
          <div class="sao-boss-badges">
            <span class="sao-boss-status-pill" data-role="boss-status"></span>
            <span class="sao-boss-phase-badge" data-role="boss-phase-badge">FASE 1: ESCUDO DE COBALTO</span>
          </div>
        </div>
        <div class="sao-boss-hp-row">
          <div class="sao-boss-hp-track">
            <div class="sao-boss-hp-under" data-role="boss-hp-under"></div>
            <div class="sao-boss-hp-trail" data-role="boss-hp-trail"></div>
            <div class="sao-boss-hp-fill" data-role="boss-hp-fill"></div>
            <div class="sao-boss-hp-ticks"></div>
          </div>
          <div class="sao-boss-bars-count" data-role="boss-bars-count">x3</div>
        </div>
        <div class="sao-boss-sub-row">
          <span class="sao-boss-poise-label">POSTURA</span>
          <div class="sao-boss-poise-track">
            <div class="sao-boss-poise-fill" data-role="boss-poise-fill"></div>
          </div>
          <div class="sao-boss-hp-num" data-role="boss-hp-num">1800 / 1800</div>
        </div>
      </div>

      <div class="sao-boss-banner" data-role="boss-banner">
        <div class="sao-boss-banner-kicker" data-role="boss-banner-kicker"></div>
        <div class="sao-boss-banner-title" data-role="boss-banner-title"></div>
        <div class="sao-boss-banner-sub" data-role="boss-banner-sub"></div>
      </div>

      <div class="sao-boss-modal" data-role="boss-modal">
        <div class="sao-boss-modal-card" data-role="boss-modal-card"></div>
      </div>
    `;

    this.root.appendChild(container);
    this.container = container;

    this.barWrapEl = container.querySelector('[data-role="boss-bar-wrap"]');
    this.nameEl = container.querySelector('[data-role="boss-name"]');
    this.titleEl = container.querySelector('[data-role="boss-title"]');
    this.phaseBadgeEl = container.querySelector('[data-role="boss-phase-badge"]');
    this.statusPillEl = container.querySelector('[data-role="boss-status"]');
    this.hpUnderEl = container.querySelector('[data-role="boss-hp-under"]');
    this.hpTrailEl = container.querySelector('[data-role="boss-hp-trail"]');
    this.hpFillEl = container.querySelector('[data-role="boss-hp-fill"]');
    this.barsCountEl = container.querySelector('[data-role="boss-bars-count"]');
    this.poiseFillEl = container.querySelector('[data-role="boss-poise-fill"]');
    this.hpNumEl = container.querySelector('[data-role="boss-hp-num"]');

    this.bannerEl = container.querySelector('[data-role="boss-banner"]');
    this.bannerKickerEl = container.querySelector('[data-role="boss-banner-kicker"]');
    this.bannerTitleEl = container.querySelector('[data-role="boss-banner-title"]');
    this.bannerSubEl = container.querySelector('[data-role="boss-banner-sub"]');

    this.modalEl = container.querySelector('[data-role="boss-modal"]');
    this.modalCardEl = container.querySelector('[data-role="boss-modal-card"]');

    this.unsubscribers.push(
      eventBus.on('boss:entered', ({ name, title, totalBars }) => {
        this.showEntranceBanner(name, title, totalBars);
      })
    );
  }

  private ensureStyles(): void {
    if (document.getElementById(BOSS_HUD_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = BOSS_HUD_STYLE_ID;
    style.textContent = BOSS_HUD_CSS;
    document.head.appendChild(style);
  }

  setBarVisible(visible: boolean): void {
    this.barWrapEl?.classList.toggle('visible', visible);
  }

  updateBossState(data: BossHudStatePayload): void {
    if (!this.barWrapEl) return;
    this.barWrapEl.classList.add('visible');
    this.barWrapEl.classList.toggle('phase-2', data.currentPhase === 2);
    this.barWrapEl.classList.toggle('phase-3', data.currentPhase === 3);

    if (this.nameEl) {
      this.nameEl.textContent = data.name.toUpperCase();
    }
    if (this.titleEl) {
      this.titleEl.textContent = `${data.title.toUpperCase()} • ANDAR ${data.floor}`;
    }

    if (this.phaseBadgeEl) {
      this.phaseBadgeEl.textContent = PHASE_LABELS[data.currentPhase];
      this.phaseBadgeEl.classList.toggle('phase-2', data.currentPhase === 2);
      this.phaseBadgeEl.classList.toggle('phase-3', data.currentPhase === 3);
    }

    if (this.statusPillEl) {
      this.statusPillEl.className = 'sao-boss-status-pill';
      if (data.statusTag === 'exposed') {
        this.statusPillEl.classList.add('exposed');
        this.statusPillEl.textContent = 'EXPOSTO 2.2x';
      } else if (data.statusTag === 'staggered') {
        this.statusPillEl.classList.add('staggered');
        this.statusPillEl.textContent = 'ATORDOADO';
      } else if (data.statusTag === 'guarding') {
        this.statusPillEl.classList.add('guarding');
        this.statusPillEl.textContent = 'ESCUDO ATIVO';
      } else if (data.statusTag === 'invulnerable') {
        this.statusPillEl.classList.add('invulnerable');
        this.statusPillEl.textContent = 'TRANSIÇÃO';
      } else {
        this.statusPillEl.textContent = '';
      }
    }

    const clampedHp = Math.max(0, Math.min(data.maxHp, data.hp));
    const barsRemaining =
      clampedHp <= 0 ? 0 : Math.min(data.totalBars, Math.ceil(clampedHp / data.barHpValue));

    // HP dentro da barra ativa atual (0..barHpValue)
    const barMinHp = Math.max(0, (data.totalBars - data.currentPhase) * data.barHpValue);
    const hpInActiveBar = Math.max(0, Math.min(data.barHpValue, clampedHp - barMinHp));
    const activePct = data.barHpValue > 0 ? (hpInActiveBar / data.barHpValue) * 100 : 0;

    if (this.hpUnderEl) {
      this.hpUnderEl.style.background = data.nextBarColor ?? '#0b1120';
    }

    if (this.hpFillEl) {
      this.hpFillEl.style.background = `linear-gradient(90deg, ${data.activeBarColor}, ${data.activeBarColor}dd)`;
      this.hpFillEl.style.width = `${activePct.toFixed(1)}%`;
    }

    if (this.hpTrailEl) {
      // Ao trocar de fase, reseta trail imediatamente para 100% para não piscar
      if (data.currentPhase !== this.lastPhaseSeen) {
        this.hpTrailEl.style.transition = 'none';
        this.hpTrailEl.style.width = '100%';
        void this.hpTrailEl.offsetWidth;
        this.hpTrailEl.style.transition = 'width 360ms ease-out';
        this.lastPhaseSeen = data.currentPhase;
      }
      this.hpTrailEl.style.width = `${activePct.toFixed(1)}%`;
    }

    if (this.barsCountEl) {
      this.barsCountEl.textContent = `x${Math.max(1, barsRemaining)}`;
      this.barsCountEl.style.borderColor = data.activeBarColor;
      this.barsCountEl.style.color = data.activeBarColor;
    }

    if (this.poiseFillEl) {
      const poisePct = data.maxPoise > 0 ? Math.max(0, Math.min(100, (data.poise / data.maxPoise) * 100)) : 0;
      this.poiseFillEl.style.width = `${poisePct.toFixed(1)}%`;
      this.poiseFillEl.classList.toggle(
        'broken',
        data.statusTag === 'exposed' || data.statusTag === 'staggered'
      );
    }

    if (this.hpNumEl) {
      this.hpNumEl.textContent = `${Math.ceil(clampedHp)} / ${data.maxHp}`;
    }
  }

  showEntranceBanner(name: string, title: string, totalBars: number): void {
    this.showBanner({
      kicker: 'FLOOR 1 • CÂMARA DO CHEFE • ZONA ANTI-CRISTAL',
      title: name.toUpperCase(),
      subtitle: `${title.toUpperCase()}  •  ${totalBars} BARRAS DE HP`,
      tone: 'entrance',
      durationMs: 2500,
    });
  }

  showPhaseTransition(phase: 2 | 3, headline: string, subtitle: string): void {
    this.showBanner({
      kicker: phase === 2 ? 'TRANSIÇÃO DE FASE • BARRA AMARELA (x2)' : 'FASE FINAL • BARRA VERMELHA (x1)',
      title: headline,
      subtitle,
      tone: phase === 2 ? 'phase2' : 'phase3',
      durationMs: 2400,
    });
  }

  private showBanner(opts: {
    kicker: string;
    title: string;
    subtitle: string;
    tone: 'entrance' | 'phase2' | 'phase3';
    durationMs: number;
  }): void {
    if (!this.bannerEl || !this.bannerKickerEl || !this.bannerTitleEl || !this.bannerSubEl) return;

    this.bannerKickerEl.textContent = opts.kicker;
    this.bannerTitleEl.textContent = opts.title;
    this.bannerSubEl.textContent = opts.subtitle;

    this.bannerEl.className = 'sao-boss-banner visible';
    if (opts.tone === 'phase2') this.bannerEl.classList.add('tone-phase2');
    if (opts.tone === 'phase3') this.bannerEl.classList.add('tone-phase3');

    if (this.bannerTimeoutId !== null) {
      window.clearTimeout(this.bannerTimeoutId);
    }
    this.bannerTimeoutId = window.setTimeout(() => {
      this.bannerEl?.classList.remove('visible');
      this.bannerTimeoutId = null;
    }, opts.durationMs);
  }

  showVictory(payload: BossVictoryPayload): void {
    if (!this.modalEl || !this.modalCardEl) return;

    const seconds = (payload.elapsedMs / 1000).toFixed(1);
    this.modalCardEl.className = 'sao-boss-modal-card';
    this.modalCardEl.innerHTML = `
      <div class="sao-boss-modal-kicker">ANDAR 1 CONQUISTADO • PORTAL DE ASCENSÃO ATIVADO</div>
      <div class="sao-boss-modal-title">CONGRATULATIONS! BOSS DEFEATED</div>

      <div class="sao-last-attack-box">
        <div class="sao-last-attack-label">★ LAST ATTACK BONUS — RELÍQUIA EXCLUSIVA</div>
        <div class="sao-last-attack-item">${payload.lastAttackBonusName}</div>
        <div class="sao-last-attack-stats">${payload.lastAttackBonusStats}</div>
      </div>

      <div class="sao-rewards-strip">
        <span class="sao-reward-chip sp-bonus">+${payload.skillPointsAwarded} PONTOS DE HABILIDADE</span>
        <span class="sao-reward-chip">+${payload.colReward} COL</span>
        <span class="sao-reward-chip">+${payload.expReward} XP</span>
        <span class="sao-reward-chip">CHAVE DE ASCENSÃO (ANDAR 2)</span>
      </div>

      <div class="sao-boss-stats-grid">
        <div>
          <div class="sao-boss-stat-val">${seconds}s</div>
          <div class="sao-boss-stat-lbl">TEMPO</div>
        </div>
        <div>
          <div class="sao-boss-stat-val">${payload.parriesLanded}</div>
          <div class="sao-boss-stat-lbl">PARRIES</div>
        </div>
        <div>
          <div class="sao-boss-stat-val">${payload.maxCombo}</div>
          <div class="sao-boss-stat-lbl">COMBO MÁX</div>
        </div>
        <div>
          <div class="sao-boss-stat-val">${payload.pillarsBroken} / 4</div>
          <div class="sao-boss-stat-lbl">PILARES</div>
        </div>
      </div>

      <div class="sao-boss-modal-actions">
        <button type="button" class="sao-boss-btn gold" data-boss-action="valbanna">VOLTAR A VALBANNA (ANDAR 1)</button>
        <button type="button" class="sao-boss-btn secondary" data-boss-action="title">TELA INICIAL</button>
      </div>
    `;

    this.bindModalActions();
    this.modalEl.classList.add('visible');
  }

  showDefeat(payload: BossDefeatPayload): void {
    if (!this.modalEl || !this.modalCardEl) return;

    const seconds = (payload.elapsedMs / 1000).toFixed(1);
    const hpPct = Math.round((payload.bossRemainingHp / Math.max(1, payload.bossMaxHp)) * 100);
    this.modalCardEl.className = 'sao-boss-modal-card defeat';
    this.modalCardEl.innerHTML = `
      <div class="sao-boss-modal-kicker">AVATAR ESTILHAÇADO • DERROTADO POR ${payload.bossName.toUpperCase()}</div>
      <div class="sao-boss-modal-title">VOCÊ CAIU</div>

      <div class="sao-boss-stats-grid">
        <div>
          <div class="sao-boss-stat-val">FASE ${payload.phaseReached}</div>
          <div class="sao-boss-stat-lbl">ALCANÇADA</div>
        </div>
        <div>
          <div class="sao-boss-stat-val">${hpPct}%</div>
          <div class="sao-boss-stat-lbl">HP DO CHEFE</div>
        </div>
        <div>
          <div class="sao-boss-stat-val">${payload.parriesLanded}</div>
          <div class="sao-boss-stat-lbl">PARRIES</div>
        </div>
        <div>
          <div class="sao-boss-stat-val">${seconds}s</div>
          <div class="sao-boss-stat-lbl">SOBREVIVÊNCIA</div>
        </div>
      </div>

      <div class="sao-boss-modal-actions">
        <button type="button" class="sao-boss-btn" data-boss-action="retry">TENTAR NOVAMENTE</button>
        <button type="button" class="sao-boss-btn secondary" data-boss-action="valbanna">VOLTAR A VALBANNA</button>
      </div>
    `;

    this.bindModalActions();
    this.modalEl.classList.add('visible');
  }

  private bindModalActions(): void {
    if (!this.modalCardEl) return;
    const buttons = this.modalCardEl.querySelectorAll<HTMLButtonElement>('[data-boss-action]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset['bossAction'] as BossHudAction | undefined;
        if (action && this.actionCallback) {
          this.actionCallback(action);
        }
      });
    });
  }

  destroy(): void {
    if (this.bannerTimeoutId !== null) {
      window.clearTimeout(this.bannerTimeoutId);
      this.bannerTimeoutId = null;
    }
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    this.actionCallback = null;
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.root = null;
  }
}
