import type { BossDefinition, EnemyDefinition } from '../../types/entities';

export type BestiaryKnowledgeLevel = 0 | 1 | 2;

export interface BestiaryEntryMetadata {
  id: string;
  name: string;
  title?: string;
  floor: number;
  tier: 'common' | 'elite' | 'boss';
  maxHp: number;
  atk: number;
  def: number;
  poise: number;
  telegraphMs: number;
  telegraphNotes: string;
  lore: string;
  weaknesses: string[];
  drops: string[];
}

export interface BestiaryEntryView {
  id: string;
  name: string;
  title?: string;
  floor: number;
  tier: 'common' | 'elite' | 'boss';
  kills: number;
  knowledgeLevel: BestiaryKnowledgeLevel;
  knowledgeLabel: string;
  maxHp?: number;
  atk?: number;
  def?: number;
  poise?: number;
  telegraphMs?: number;
  telegraphNotes?: string;
  lore?: string;
  weaknesses?: string[];
  drops?: string[];
}

const DEFAULT_FLOOR1_METADATA: readonly BestiaryEntryMetadata[] = [
  {
    id: 'kobold-scout',
    name: 'Batedor Kobold',
    floor: 1,
    tier: 'common',
    maxHp: 165,
    atk: 108,
    def: 18,
    poise: 45,
    telegraphMs: 550,
    telegraphNotes: 'Investida frontal com machadinha após brilho amarelo curto (550ms). Excelente alvo para Parry Perfeito.',
    lore: 'Batedores da legião de cobalto que patrulham a Muralha Exterior. Caçam aventureiros solitários em grupos coordenados.',
    weaknesses: ['Parry Perfeito expõe por 1.8s (2.2x dano)', 'Baixa postura: Slant quebra guarda rapidamente'],
    drops: ['22 Col', 'Lingote de Ferro (chance)'],
  },
  {
    id: 'ruin-stalker',
    name: 'Espreitador das Ruínas',
    floor: 1,
    tier: 'common',
    maxHp: 150,
    atk: 118,
    def: 14,
    poise: 35,
    telegraphMs: 600,
    telegraphNotes: 'Flanqueia rapidamente e executa bote veloz com garras (600ms). Mantenha distância ou esquive lateralmente.',
    lore: 'Predadores sombrios que se escondem nas galerias escuras das Catacumbas de Valbanna, atraídos pelo som de aço.',
    weaknesses: ['DEF muito baixa (14)', 'Vulnerável a Sword Skills em arco amplo'],
    drops: ['26 Col', 'Lingote de Ferro (chance)'],
  },
  {
    id: 'kobold-sentinel',
    name: 'Sentinela Kobold',
    floor: 1,
    tier: 'common',
    maxHp: 210,
    atk: 112,
    def: 32,
    poise: 70,
    telegraphMs: 600,
    telegraphNotes: 'Golpe pesado precedido por postura defensiva (600ms). Evite trocar golpes sem quebrar sua postura.',
    lore: 'Soldados veteranos equipados com escudos de ferro batido. Protegem as passagens para a Cripta e a guarda pessoal de Varkul.',
    weaknesses: ['Ataques Pesados [K] e Vorpal Strike penetram sua armadura', 'Parry anula seu golpe de escudo'],
    drops: ['30 Col', 'Lingote de Ferro'],
  },
  {
    id: 'kobold-executioner',
    name: 'Carrasco Kobold de Ferro',
    floor: 1,
    tier: 'elite',
    maxHp: 460,
    atk: 145,
    def: 38,
    poise: 120,
    telegraphMs: 720,
    telegraphNotes: 'Combina cortes amarelos parriáveis com esmagamentos carmesim imbloqueáveis (720ms). Esquive dos golpes vermelhos!',
    lore: 'Guardião de elite das profundezas da Cripta. Seu machado colossal já encerrou a jornada de dezenas de jogadores da vanguarda.',
    weaknesses: ['Recuperação longa após ataques carmesim', 'Sangramento e Críticos aceleram o abate'],
    drops: ['120 Col', 'Fragmento de Cobalto'],
  },
  {
    id: 'boss-cobalt-kobold-lord',
    name: 'Varkul',
    title: 'O Senhor Kobold de Cobalto',
    floor: 1,
    tier: 'boss',
    maxHp: 1800,
    atk: 165,
    def: 42,
    poise: 180,
    telegraphMs: 680,
    telegraphNotes: '3 fases distintas: Fase 1 (Machado & Escudo), Fase 2 (Nodachi de Cobalto com combos duplos), Fase 3 (Fúria Carmesim com salto e redemoinho 360°).',
    lore: 'Soberano do Andar 1 da Torre das Cem Lâminas. Ao perder sua primeira barra de vida, descarta o machado e empunha sua lendária Nodachi de Cobalto. Sua câmara é uma Zona Anti-Cristal.',
    weaknesses: ['Parry na Fase 1/2 abre janelas massivas de SP e dano 2.2x', 'Esquive com i-frames nos ataques carmesim da Fase 3'],
    drops: ['500 Col', 'Fragmento de Cobalto x2', 'Manto da Meia-Noite (Last Attack Bonus)'],
  },
];

export function getKnowledgeLevel(kills: number): BestiaryKnowledgeLevel {
  if (kills >= 3) return 2;
  if (kills >= 1) return 1;
  return 0;
}

export function getKnowledgeLabel(level: BestiaryKnowledgeLevel): string {
  switch (level) {
    case 0:
      return 'Desconhecido';
    case 1:
      return 'Atributos & Telegraph';
    case 2:
      return 'Lore Completa & Fraquezas';
  }
}

export class BestiaryStore {
  private readonly catalog = new Map<string, BestiaryEntryMetadata>();
  private kills: Record<string, number> = {};

  constructor(
    enemies?: readonly EnemyDefinition[],
    bosses?: readonly BossDefinition[],
    initialKills?: Record<string, number>
  ) {
    for (const entry of DEFAULT_FLOOR1_METADATA) {
      this.catalog.set(entry.id, {
        ...entry,
        weaknesses: [...entry.weaknesses],
        drops: [...entry.drops],
      });
    }

    if (enemies) {
      for (const e of enemies) {
        const existing = this.catalog.get(e.id);
        this.catalog.set(e.id, {
          id: e.id,
          name: e.name,
          floor: e.floor,
          tier: e.tier,
          maxHp: e.maxHp,
          atk: e.atk,
          def: e.def,
          poise: e.poise,
          telegraphMs: e.telegraphMs,
          telegraphNotes:
            existing?.telegraphNotes ??
            `Telegraph padrão de ${e.telegraphMs}ms antes do impacto.`,
          lore:
            existing?.lore ??
            `Criatura hostil do Andar ${e.floor} registrada pelos batedores de Valbanna.`,
          weaknesses: existing?.weaknesses ?? ['Vulnerável a Parry Perfeito e quebra de postura'],
          drops: existing?.drops ?? [`${e.colReward} Col`],
        });
      }
    }

    if (bosses) {
      for (const b of bosses) {
        const existing = this.catalog.get(b.id);
        const totalHp = b.phases.reduce((sum, p) => sum + p.hpBarValue, 0);
        this.catalog.set(b.id, {
          id: b.id,
          name: b.name,
          title: b.title,
          floor: b.floor,
          tier: 'boss',
          maxHp: totalHp > 0 ? totalHp : existing?.maxHp ?? 1800,
          atk: existing?.atk ?? 165,
          def: existing?.def ?? 42,
          poise: existing?.poise ?? 180,
          telegraphMs: existing?.telegraphMs ?? 680,
          telegraphNotes:
            existing?.telegraphNotes ??
            `${b.totalBars} fases progressivas com padrões intensificados.`,
          lore:
            existing?.lore ??
            `${b.name}, ${b.title} — Guardião do Andar ${b.floor}.`,
          weaknesses: existing?.weaknesses ?? ['Parry nas fases iniciais e esquiva em golpes carmesim'],
          drops: existing?.drops ?? [`Last Attack Bonus: ${b.lastAttackBonusItemId}`],
        });
      }
    }

    if (initialKills) {
      this.loadKills(initialKills);
    }
  }

  recordKill(enemyId: string, amount = 1): number {
    const safeAmount = Math.max(1, Math.floor(amount));
    const next = (this.kills[enemyId] ?? 0) + safeAmount;
    this.kills[enemyId] = next;
    return next;
  }

  getKills(enemyId: string): number {
    return this.kills[enemyId] ?? 0;
  }

  getAllKills(): Record<string, number> {
    return { ...this.kills };
  }

  loadKills(kills: Record<string, number>): void {
    const sanitized: Record<string, number> = {};
    for (const [key, value] of Object.entries(kills)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        sanitized[key] = Math.floor(value);
      }
    }
    this.kills = sanitized;
  }

  reset(): void {
    this.kills = {};
  }

  getEntryView(id: string): BestiaryEntryView | null {
    const meta = this.catalog.get(id);
    if (!meta) return null;

    const kills = this.getKills(id);
    const knowledgeLevel = getKnowledgeLevel(kills);
    const knowledgeLabel = getKnowledgeLabel(knowledgeLevel);

    const view: BestiaryEntryView = {
      id: meta.id,
      name: knowledgeLevel === 0 ? '??? (Desconhecido)' : meta.name,
      floor: meta.floor,
      tier: meta.tier,
      kills,
      knowledgeLevel,
      knowledgeLabel,
    };

    if (knowledgeLevel >= 1) {
      if (meta.title) view.title = meta.title;
      view.maxHp = meta.maxHp;
      view.atk = meta.atk;
      view.def = meta.def;
      view.poise = meta.poise;
      view.telegraphMs = meta.telegraphMs;
      view.telegraphNotes = meta.telegraphNotes;
    }

    if (knowledgeLevel >= 2) {
      view.lore = meta.lore;
      view.weaknesses = [...meta.weaknesses];
      view.drops = [...meta.drops];
    }

    return view;
  }

  getAllEntries(): BestiaryEntryView[] {
    const list: BestiaryEntryView[] = [];
    for (const id of this.catalog.keys()) {
      const view = this.getEntryView(id);
      if (view) list.push(view);
    }
    return list;
  }
}
