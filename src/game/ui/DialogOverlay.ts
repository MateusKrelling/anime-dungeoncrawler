const DIALOG_STYLE_ID = 'aethelgard-dialog-overlay-styles';

export type DialogKind = 'npc' | 'diary' | 'rumor_board' | 'system';

export interface DialogActionButton {
  label: string;
  onClick: () => void;
}

export interface DialogContent {
  kind: DialogKind;
  name: string;
  title: string;
  lines: string[];
  footer?: string;
  actionButton?: DialogActionButton;
}

const DIALOG_CSS = `
.sao-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 35;
  display: none;
  align-items: flex-end;
  justify-content: center;
  padding: 28px 24px 44px;
  background: radial-gradient(circle at 50% 80%, rgba(15, 23, 42, 0.35), rgba(4, 8, 18, 0.68));
  backdrop-filter: blur(3px);
  pointer-events: auto;
  font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
  color: #f8fafc;
}

.sao-dialog-backdrop.open {
  display: flex;
  animation: sao-dialog-in 150ms ease-out;
}

@keyframes sao-dialog-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.sao-dialog-panel {
  width: 720px;
  max-width: 94vw;
  background: linear-gradient(155deg, rgba(10, 20, 42, 0.94), rgba(15, 23, 42, 0.88));
  border: 1px solid rgba(56, 189, 248, 0.68);
  border-left: 5px solid #38bdf8;
  box-shadow: 0 18px 54px rgba(0, 0, 0, 0.72), inset 0 0 26px rgba(56, 189, 248, 0.12);
  padding: 20px 24px 18px;
  clip-path: polygon(0 0, 100% 0, 98.2% 100%, 0 100%);
  position: relative;
}

.sao-dialog-panel.kind-diary {
  border-color: rgba(250, 204, 21, 0.72);
  border-left-color: #facc15;
  box-shadow: 0 18px 54px rgba(0, 0, 0, 0.75), inset 0 0 26px rgba(250, 204, 21, 0.11);
}

.sao-dialog-panel.kind-rumor_board {
  border-color: rgba(52, 211, 153, 0.7);
  border-left-color: #34d399;
  box-shadow: 0 18px 54px rgba(0, 0, 0, 0.75), inset 0 0 26px rgba(52, 211, 153, 0.11);
}

.sao-dialog-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.24);
}

.sao-dialog-kicker {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2.2px;
  text-transform: uppercase;
  color: #38bdf8;
  margin-bottom: 3px;
}

.sao-dialog-panel.kind-diary .sao-dialog-kicker {
  color: #fde047;
}

.sao-dialog-panel.kind-rumor_board .sao-dialog-kicker {
  color: #6ee7b7;
}

.sao-dialog-name {
  font-size: 21px;
  font-weight: 800;
  letter-spacing: 0.6px;
  color: #f8fafc;
  line-height: 1.15;
}

.sao-dialog-title {
  font-size: 12px;
  font-weight: 600;
  color: #94a3b8;
  margin-top: 2px;
}

.sao-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 15px;
  line-height: 1.58;
  color: #e2e8f0;
  margin-bottom: 16px;
  max-height: 44vh;
  overflow-y: auto;
  padding-right: 4px;
}

.sao-dialog-body p {
  margin: 0;
}

.sao-dialog-panel.kind-diary .sao-dialog-body {
  font-style: italic;
  color: #fef3c7;
}

.sao-dialog-footer-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.sao-dialog-footer-meta {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: #7dd3fc;
}

.sao-dialog-panel.kind-diary .sao-dialog-footer-meta {
  color: #fde68a;
}

.sao-dialog-panel.kind-rumor_board .sao-dialog-footer-meta {
  color: #6ee7b7;
}

.sao-dialog-close-btn {
  cursor: pointer;
  padding: 8px 18px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  border: 1px solid rgba(56, 189, 248, 0.78);
  background: rgba(14, 165, 233, 0.24);
  color: #f8fafc;
  transition: background 120ms ease, box-shadow 120ms ease, transform 100ms ease;
}

.sao-dialog-close-btn:hover {
  background: rgba(56, 189, 248, 0.4);
  box-shadow: 0 0 16px rgba(56, 189, 248, 0.55);
  transform: translateY(-1px);
}
`;

const KICKER_BY_KIND: Record<DialogKind, string> = {
  npc: 'DIÁLOGO • VILA DE VALBANNA',
  diary: 'DIÁRIO DE EXPLORADOR CAÍDO',
  rumor_board: 'QUADRO DE RUMORES • VANGUARD',
  system: 'SISTEMA AETHELGARD',
};

export class DialogOverlay {
  private backdrop: HTMLDivElement | null = null;
  private panel: HTMLDivElement | null = null;
  private kickerEl: HTMLDivElement | null = null;
  private nameEl: HTMLDivElement | null = null;
  private titleEl: HTMLDivElement | null = null;
  private bodyEl: HTMLDivElement | null = null;
  private footerEl: HTMLDivElement | null = null;
  private actionBtnEl: HTMLButtonElement | null = null;
  private actionBtnHandler: (() => void) | null = null;
  private openState = false;
  private openedAtMs = 0;
  private onCloseCallback: (() => void) | null = null;
  private keydownHandler: ((ev: KeyboardEvent) => void) | null = null;

  mount(): void {
    this.ensureStyles();
    const root = document.getElementById('hud-root');
    if (!root) return;

    const existing = root.querySelector('.sao-dialog-backdrop');
    if (existing) {
      existing.remove();
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'sao-dialog-backdrop';
    backdrop.innerHTML = `
      <div class="sao-dialog-panel" data-role="dialog-panel">
        <div class="sao-dialog-header">
          <div>
            <div class="sao-dialog-kicker" data-role="dialog-kicker"></div>
            <div class="sao-dialog-name" data-role="dialog-name"></div>
            <div class="sao-dialog-title" data-role="dialog-title"></div>
          </div>
          <button type="button" class="sao-dialog-close-btn" data-action="close-dialog">
            FECHAR [E / F / ESC]
          </button>
        </div>
        <div class="sao-dialog-body" data-role="dialog-body"></div>
        <div class="sao-dialog-footer-row">
          <div class="sao-dialog-footer-meta" data-role="dialog-footer"></div>
          <button type="button" class="sao-dialog-close-btn" data-action="dialog-extra" style="display:none;border-color:#facc15;background:rgba(202,138,4,0.3);color:#fef08a;"></button>
        </div>
      </div>
    `;

    root.appendChild(backdrop);
    this.backdrop = backdrop;
    this.panel = backdrop.querySelector('[data-role="dialog-panel"]');
    this.kickerEl = backdrop.querySelector('[data-role="dialog-kicker"]');
    this.nameEl = backdrop.querySelector('[data-role="dialog-name"]');
    this.titleEl = backdrop.querySelector('[data-role="dialog-title"]');
    this.bodyEl = backdrop.querySelector('[data-role="dialog-body"]');
    this.footerEl = backdrop.querySelector('[data-role="dialog-footer"]');
    this.actionBtnEl = backdrop.querySelector<HTMLButtonElement>('[data-action="dialog-extra"]');

    const closeBtn = backdrop.querySelector<HTMLButtonElement>('[data-action="close-dialog"]');
    closeBtn?.addEventListener('click', () => this.close());
    this.actionBtnEl?.addEventListener('click', () => {
      const handler = this.actionBtnHandler;
      this.close();
      if (handler) handler();
    });
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        this.close();
      }
    });

    this.keydownHandler = (ev: KeyboardEvent) => {
      if (!this.openState) return;
      if (performance.now() - this.openedAtMs < 180) return;

      if (
        ev.code === 'Escape' ||
        ev.code === 'KeyE' ||
        ev.code === 'KeyF' ||
        ev.code === 'Enter' ||
        ev.code === 'Space'
      ) {
        ev.preventDefault();
        ev.stopPropagation();
        this.close();
      }
    };
    window.addEventListener('keydown', this.keydownHandler, true);
  }

  open(content: DialogContent, onClose?: () => void): void {
    if (!this.backdrop) {
      this.mount();
    }
    if (!this.backdrop || !this.panel || !this.kickerEl || !this.nameEl || !this.titleEl || !this.bodyEl || !this.footerEl) {
      return;
    }

    this.panel.className = `sao-dialog-panel kind-${content.kind}`;
    this.kickerEl.textContent = KICKER_BY_KIND[content.kind];
    this.nameEl.textContent = content.name;
    this.titleEl.textContent = content.title;

    this.bodyEl.innerHTML = '';
    for (const line of content.lines) {
      const p = document.createElement('p');
      p.textContent = line;
      this.bodyEl.appendChild(p);
    }

    this.footerEl.textContent = content.footer ?? 'PRESSIONE [E], [F] OU [ESC] PARA FECHAR';

    if (this.actionBtnEl) {
      if (content.actionButton) {
        this.actionBtnEl.textContent = content.actionButton.label;
        this.actionBtnEl.style.display = 'inline-flex';
        this.actionBtnHandler = content.actionButton.onClick;
      } else {
        this.actionBtnEl.style.display = 'none';
        this.actionBtnHandler = null;
      }
    }

    this.onCloseCallback = onClose ?? null;
    this.openState = true;
    this.openedAtMs = performance.now();
    this.backdrop.classList.add('open');
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.actionBtnHandler = null;
    this.backdrop?.classList.remove('open');
    const cb = this.onCloseCallback;
    this.onCloseCallback = null;
    if (cb) {
      cb();
    }
  }

  isOpen(): boolean {
    return this.openState;
  }

  destroy(): void {
    this.close();
    if (this.keydownHandler) {
      window.removeEventListener('keydown', this.keydownHandler, true);
      this.keydownHandler = null;
    }
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    this.backdrop = null;
    this.panel = null;
    this.kickerEl = null;
    this.nameEl = null;
    this.titleEl = null;
    this.bodyEl = null;
    this.footerEl = null;
  }

  private ensureStyles(): void {
    if (document.getElementById(DIALOG_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = DIALOG_STYLE_ID;
    style.textContent = DIALOG_CSS;
    document.head.appendChild(style);
  }
}
