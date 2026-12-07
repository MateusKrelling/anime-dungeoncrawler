import * as THREE from 'three';

let cachedGradientMap: THREE.DataTexture | null = null;

/**
 * Cria um gradient map de 4 faixas para cel-shading estilo anime (Genshin / SAO).
 */
export function getAnimeToonGradientMap(): THREE.DataTexture {
  if (cachedGradientMap) return cachedGradientMap;
  const bands = new Uint8Array([
    126, 136, 172, 255,  // Sombra anime azul-lavanda (nunca preto chapado!)
    176, 186, 212, 255,  // Meio-tom suave
    226, 232, 245, 255,  // Luz principal
    255, 255, 255, 255,  // Highlight anime nítido
  ]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedGradientMap = tex;
  return tex;
}

export function createAnimeToonMaterial(params: {
  color: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color: params.color,
    emissive: params.emissive !== undefined ? new THREE.Color(params.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: params.emissiveIntensity ?? 0,
    gradientMap: getAnimeToonGradientMap(),
    transparent: params.transparent ?? false,
    opacity: params.opacity ?? 1,
    side: params.side ?? THREE.FrontSide,
  });
}

const outlineMaterialCache = new Map<number, THREE.MeshBasicMaterial>();

function getOutlineMaterial(colorHex: number): THREE.MeshBasicMaterial {
  let mat = outlineMaterialCache.get(colorHex);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.BackSide,
      depthWrite: true,
    });
    outlineMaterialCache.set(colorHex, mat);
  }
  return mat;
}

/**
 * Converte uma hierarquia GLB para estética Anime Cel-Shaded 3D com sombras reais
 * e outline invert-hull opcional nos meshes opacos.
 */
export function applyAnimeToonStyle(
  root: THREE.Object3D,
  options: { outline?: boolean; outlineThickness?: number; outlineColor?: number } = {}
): void {
  const { outline = true, outlineThickness = 1.035, outlineColor = 0x070b14 } = options;
  const gradientMap = getAnimeToonGradientMap();
  const meshesToOutline: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.isAnimeOutline) return;

    const srcMat = obj.material;
    const convertMat = (mat: THREE.Material): THREE.Material => {
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhongMaterial) {
        const toon = new THREE.MeshToonMaterial({
          color: mat.color.clone(),
          emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
          emissiveIntensity: mat.emissiveIntensity ?? 0,
          map: mat.map ?? null,
          transparent: mat.transparent,
          opacity: mat.opacity,
          side: mat.side,
          gradientMap,
        });
        return toon;
      }
      return mat;
    };

    if (Array.isArray(srcMat)) {
      obj.material = srcMat.map(convertMat);
    } else if (srcMat) {
      obj.material = convertMat(srcMat);
    }

    const firstMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const isTransparent = firstMat && 'transparent' in firstMat ? Boolean(firstMat.transparent) : false;
    const isStrongEmissive =
      firstMat instanceof THREE.MeshToonMaterial && firstMat.emissiveIntensity > 1.2;

    obj.castShadow = !isTransparent;
    obj.receiveShadow = true;

    if (outline && !isTransparent && !isStrongEmissive) {
      meshesToOutline.push(obj);
    }
  });

  if (outline) {
    const outMat = getOutlineMaterial(outlineColor);
    for (const mesh of meshesToOutline) {
      const outlineMesh = new THREE.Mesh(mesh.geometry, outMat);
      outlineMesh.name = `${mesh.name}_Outline`;
      outlineMesh.userData.isAnimeOutline = true;
      outlineMesh.scale.setScalar(outlineThickness);
      outlineMesh.castShadow = false;
      outlineMesh.receiveShadow = false;
      mesh.add(outlineMesh);
    }
  }
}

/**
 * Gera uma textura procedural nítida de paralelepípedos / lajes de pedra para o piso 3D.
 */
export function createStoneTileTexture(variant: 'valbanna' | 'catacombs' | 'boss'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (variant === 'valbanna') {
      ctx.fillStyle = '#9aa8b8';
      ctx.fillRect(0, 0, size, size);
      const colors = ['#cbd5e1', '#d6dee8', '#b8c5d4', '#c3cedb'];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const ox = (r % 2) * 32;
          const x = (c * 64 + ox) % size;
          const y = r * 64;
          ctx.fillStyle = colors[(r * 3 + c) % colors.length] ?? '#cbd5e1';
          ctx.fillRect(x + 3, y + 3, 58, 58);
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 2, y + 2, 60, 60);
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(x + 5, y + 5, 52, 8);
        }
      }
    } else if (variant === 'boss') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, size, size);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const x = c * 64;
          const y = r * 64;
          ctx.fillStyle = (r + c) % 2 === 0 ? '#1e293b' : '#172033';
          ctx.fillRect(x + 2, y + 2, 60, 60);
          ctx.strokeStyle = '#0ea5e9';
          ctx.globalAlpha = 0.22;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 6, y + 6, 52, 52);
          ctx.globalAlpha = 1;
        }
      }
    } else {
      ctx.fillStyle = '#0b1120';
      ctx.fillRect(0, 0, size, size);
      const colors = ['#1e293b', '#263349', '#1b2638', '#223045'];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const ox = (r % 2) * 32;
          const x = (c * 64 + ox) % size;
          const y = r * 64;
          ctx.fillStyle = colors[(r * 5 + c) % colors.length] ?? '#1e293b';
          ctx.fillRect(x + 3, y + 3, 58, 58);
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 4;
          ctx.strokeRect(x + 2, y + 2, 60, 60);
          ctx.fillStyle = 'rgba(148,163,184,0.08)';
          ctx.fillRect(x + 5, y + 5, 52, 6);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
