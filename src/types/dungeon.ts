export type ZoneType = 'safe_town' | 'corridor' | 'ambush' | 'crypt' | 'secret_room' | 'boss_chamber';

export type TrapType = 'retractable_spikes' | 'dart_pressure_plate' | 'sealed_ambush_gate';

export interface TrapPlacement {
  id: string;
  type: TrapType;
  x: number;
  y: number;
  damage: number;
  cooldownMs: number;
  detectableRange: number;
}

export interface ShortcutGate {
  id: string;
  fromZoneId: string;
  toZoneId: string;
  leverPosition: { x: number; y: number };
  gatePosition: { x: number; y: number };
  initiallyLocked: boolean;
}

export interface LoreTrigger {
  id: string;
  title: string;
  author: string;
  zoneId: string;
  x: number;
  y: number;
  body: string;
}

export interface DungeonZone {
  id: string;
  name: string;
  type: ZoneType;
  bounds: { x: number; y: number; width: number; height: number };
  enemySpawns: Array<{ enemyId: string; x: number; y: number }>;
  traps: TrapPlacement[];
  isSecret?: boolean;
}

export interface FloorDefinition {
  floorNumber: number;
  name: string;
  theme: string;
  safeTownZoneId: string;
  bossId: string;
  bossZoneId: string;
  zones: DungeonZone[];
  shortcuts: ShortcutGate[];
  loreTriggers: LoreTrigger[];
}
