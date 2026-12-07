export type AssetSubcategory =
  | 'personagens'
  | 'inimigos'
  | 'chefes'
  | 'cenario'
  | 'ui'
  | 'itens'
  | 'vfx';

export interface AssetEntry {
  id: string;
  name: string;
  subcategory: AssetSubcategory;
  type: '2d' | 'svg';
  animated: boolean;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
  imagePath: string;
  spritesheetPath?: string;
  spritesheetMetaPath?: string;
  sourceRepoPath: string;
  validatedHash: string;
}

export interface AssetManifest {
  schemaVersion: 1;
  updatedAt: string;
  assets: AssetEntry[];
}
