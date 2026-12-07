export type AssetSubcategory =
  | 'personagens'
  | 'inimigos'
  | 'chefes'
  | 'cenario'
  | 'ui'
  | 'itens'
  | 'vfx'
  | 'modelos3d';

export interface AssetEntry {
  id: string;
  name: string;
  subcategory: AssetSubcategory;
  type: '2d' | 'svg' | '3d';
  animated: boolean;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
  imagePath: string;
  modelPath?: string;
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
