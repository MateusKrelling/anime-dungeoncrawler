import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetManifest } from '@/types/assets';
import { applyAnimeToonStyle, createAnimeToonMaterial } from '@/game3d/ToonMaterials';

export interface LoadedModel3D {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export class AssetLoader3D {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<string, LoadedModel3D>();
  private manifest: AssetManifest | null = null;

  async loadManifestAndModels(): Promise<AssetManifest | null> {
    try {
      const res = await fetch('assets/manifest.json');
      if (!res.ok) return null;
      const manifest = (await res.json()) as AssetManifest;
      this.manifest = manifest;

      const models3d = manifest.assets.filter((a) => a.type === '3d' && a.modelPath);
      await Promise.all(
        models3d.map(async (entry) => {
          if (!entry.modelPath) return;
          try {
            const gltf = await this.loader.loadAsync(entry.modelPath);
            applyAnimeToonStyle(gltf.scene, { outline: true, outlineThickness: 1.032 });
            this.templates.set(entry.id, {
              scene: gltf.scene,
              animations: gltf.animations ?? [],
            });
          } catch {
            // Fallback procedural anime 3D será usado se o GLB falhar
          }
        })
      );
      return manifest;
    } catch {
      return null;
    }
  }

  getManifest(): AssetManifest | null {
    return this.manifest;
  }

  getLoadedModelCount(): number {
    return this.templates.size;
  }

  hasModel(id: string): boolean {
    const resolved = AssetLoader3D.MODEL_ID_ALIASES[id] ?? id;
    return this.templates.has(resolved) || this.templates.has(id);
  }

  instantiate(id: string): THREE.Group {
    const resolved = AssetLoader3D.MODEL_ID_ALIASES[id] ?? id;
    const tpl = this.templates.get(resolved) ?? this.templates.get(id);
    if (tpl) {
      return tpl.scene.clone(true);
    }
    return this.buildProceduralFallback(id);
  }

  private static readonly MODEL_ID_ALIASES: Record<string, string> = {
    'hero-swordsman': 'hero-swordsman-3d',
    'hero-swordsman-idle': 'hero-swordsman-3d',
    'kobold-scout': 'kobold-scout-3d',
    'kobold-sentinel': 'kobold-sentinel-3d',
    'kobold-executioner': 'kobold-executioner-3d',
    'ruin-stalker': 'ruin-stalker-3d',
    'boss-cobalt-kobold-lord': 'boss-varkul-3d',
    'npc-blacksmith': 'npc-blacksmith-3d',
    'npc-crystal-merchant': 'npc-crystal-merchant-3d',
    'npc-vanguard-scout': 'npc-vanguard-scout-3d',
  };

  private buildProceduralFallback(id: string): THREE.Group {
    const root = new THREE.Group();
    root.name = id;

    const isBoss = id.includes('boss') || id.includes('varkul');
    const isHero = id.includes('hero');
    const isBeast = id.includes('stalker');
    const scale = isBoss ? 1.65 : isHero ? 1.0 : 0.9;

    const bodyColor = isHero
      ? 0x1e293b
      : isBoss
        ? 0x1d4ed8
        : isBeast
          ? 0x312e81
          : id.includes('sentinel')
            ? 0x475569
            : 0x7c2d12;

    const accentColor = isHero ? 0x38bdf8 : isBoss ? 0x22d3ee : isBeast ? 0xf59e0b : 0xef4444;

    const torso = new THREE.Group();
    torso.name = 'Torso';
    torso.position.y = 0.95 * scale;
    root.add(torso);

    const chest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24 * scale, 0.34 * scale, 0.78 * scale, 8),
      createAnimeToonMaterial({ color: bodyColor })
    );
    torso.add(chest);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.5 * scale, 0.08 * scale, 0.42 * scale),
      createAnimeToonMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 1.2 })
    );
    trim.position.y = 0.16 * scale;
    torso.add(trim);

    const head = new THREE.Group();
    head.name = 'Head';
    head.position.y = 0.56 * scale;
    torso.add(head);

    const skull = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 * scale, 12, 10),
      createAnimeToonMaterial({ color: isHero ? 0xfde6d2 : bodyColor })
    );
    head.add(skull);

    const eyeGeo = new THREE.BoxGeometry(0.06 * scale, 0.03 * scale, 0.04 * scale);
    const eyeMat = createAnimeToonMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 2.0 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.07 * scale, 0.02 * scale, 0.19 * scale);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.07 * scale;
    head.add(eyeL, eyeR);

    const armRight = new THREE.Group();
    armRight.name = 'ArmRight';
    armRight.position.set(-0.34 * scale, 0.22 * scale, 0);
    torso.add(armRight);

    const weaponPivot = new THREE.Group();
    weaponPivot.name = 'WeaponPivot';
    weaponPivot.position.set(0, -0.35 * scale, 0.12 * scale);
    armRight.add(weaponPivot);

    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.07 * scale, 1.15 * scale, 0.14 * scale),
      createAnimeToonMaterial({ color: 0xe2e8f0, emissive: accentColor, emissiveIntensity: 0.55 })
    );
    blade.position.y = 0.45 * scale;
    blade.rotation.x = Math.PI * 0.35;
    weaponPivot.add(blade);

    const cape = new THREE.Group();
    cape.name = 'Cape';
    cape.position.set(0, 0.32 * scale, -0.22 * scale);
    torso.add(cape);
    const capeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.56 * scale, 0.9 * scale, 0.05 * scale),
      createAnimeToonMaterial({ color: isHero ? 0x0f172a : 0x450a0a })
    );
    capeMesh.position.y = -0.45 * scale;
    cape.add(capeMesh);

    const legGeo = new THREE.CylinderGeometry(0.09 * scale, 0.08 * scale, 0.6 * scale, 6);
    const legMat = createAnimeToonMaterial({ color: 0x0f172a });
    const legL = new THREE.Group();
    legL.name = 'LegLeft';
    legL.position.set(0.14 * scale, 0.55 * scale, 0);
    const legLMesh = new THREE.Mesh(legGeo, legMat);
    legLMesh.position.y = -0.25 * scale;
    legL.add(legLMesh);

    const legR = new THREE.Group();
    legR.name = 'LegRight';
    legR.position.set(-0.14 * scale, 0.55 * scale, 0);
    const legRMesh = new THREE.Mesh(legGeo, legMat);
    legRMesh.position.y = -0.25 * scale;
    legR.add(legRMesh);
    root.add(legL, legR);

    applyAnimeToonStyle(root, { outline: true, outlineThickness: 1.035 });
    return root;
  }
}
