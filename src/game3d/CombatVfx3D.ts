import * as THREE from 'three';

interface TransientVfx {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
}

interface FloatingNumber {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  age: number;
  duration: number;
}

/**
 * Gerenciador de VFX 3D Anime de alto impacto:
 * - Arcos de espada 3D luminosos (Bloom)
 * - Telegraphs 3D no chão (âmbar aparável / carmesim indefensável) com preenchimento progressivo
 * - Faíscas de Parry Perfeito 3D + luz instantânea
 * - Estilhaçamento Poligonal 3D estilo SAO na morte de inimigos/chefe
 * - Números de dano projetados em tela
 */
export class CombatVfx3D {
  private readonly scene: THREE.Scene;
  private readonly effects: TransientVfx[] = [];
  private readonly floatingNumbers: FloatingNumber[] = [];
  private readonly overlayRoot: HTMLDivElement;

  constructor(scene: THREE.Scene, hudRoot: HTMLElement) {
    this.scene = scene;
    const container = document.createElement('div');
    container.id = 'vfx-3d-numbers';
    container.style.cssText =
      'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:12;font-family:Segoe UI,system-ui,sans-serif;';
    hudRoot.appendChild(container);
    this.overlayRoot = container;
  }

  spawnSlashArc(
    origin: THREE.Vector3,
    yaw: number,
    options: { color: number; radius?: number; tilt?: number; duration?: number; thickness?: number }
  ): void {
    const { color, radius = 2.1, tilt = 0.18, duration = 0.24, thickness = 0.45 } = options;
    const geo = new THREE.RingGeometry(Math.max(0.3, radius - thickness), radius, 24, 1, -Math.PI * 0.45, Math.PI * 0.9);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(origin.x, origin.y + 1.1, origin.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw;
    mesh.rotation.x = Math.PI / 2 + tilt;
    this.scene.add(mesh);

    this.effects.push({
      mesh,
      age: 0,
      duration,
      update: (t) => {
        mesh.rotation.z = -0.7 + t * 1.65;
        const s = 0.88 + t * 0.38;
        mesh.scale.set(s, s, s);
        mat.opacity = (1 - t) * 0.95;
      },
    });
  }

  spawnParrySpark(pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 1.2, pos.z);

    // Anel de choque dourado-ciano
    const ringGeo = new THREE.RingGeometry(0.15, 0.35, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    group.add(ring);

    // Raios estrelados 3D
    const rays: Array<{ mesh: THREE.Mesh; dir: THREE.Vector3 }> = [];
    const rayGeo = new THREE.OctahedronGeometry(0.08, 0);
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(rayGeo, rayMat);
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI;
      const dir = new THREE.Vector3(
        Math.cos(theta) * Math.cos(phi),
        Math.sin(phi) + 0.25,
        Math.sin(theta) * Math.cos(phi)
      ).normalize();
      m.scale.set(0.6, 2.8, 0.6);
      group.add(m);
      rays.push({ mesh: m, dir });
    }

    const flashLight = new THREE.PointLight(0xfef08a, 8, 9);
    group.add(flashLight);
    this.scene.add(group);

    this.effects.push({
      mesh: group,
      age: 0,
      duration: 0.42,
      update: (t, dt) => {
        ring.scale.setScalar(1 + t * 5.2);
        ring.rotation.x += dt * 6;
        ring.rotation.y += dt * 8;
        ringMat.opacity = 1 - t;
        rayMat.opacity = 1 - t;
        flashLight.intensity = 8 * (1 - t);
        for (const r of rays) {
          r.mesh.position.addScaledVector(r.dir, dt * 8.5);
        }
      },
    });
  }

  /**
   * Efeito icônico SAO/Aincrad: inimigo se desfaz em dezenas de polígonos luminosos 3D!
   */
  spawnPolygonShatter(pos: THREE.Vector3, isBoss = false): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + (isBoss ? 1.5 : 1.0), pos.z);

    const count = isBoss ? 56 : 26;
    const shardGeo = new THREE.TetrahedronGeometry(isBoss ? 0.22 : 0.14, 0);
    const palette = isBoss ? [0x38bdf8, 0xa855f7, 0xfef08a, 0xef4444] : [0x38bdf8, 0x22d3ee, 0xc084fc, 0xe2e8f0];
    const shards: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; rotVel: THREE.Vector3; mat: THREE.MeshBasicMaterial }> = [];

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length] ?? 0x38bdf8,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(shardGeo, mat);
      mesh.position.set(
        (Math.random() - 0.5) * (isBoss ? 1.4 : 0.7),
        (Math.random() - 0.5) * (isBoss ? 2.0 : 1.1),
        (Math.random() - 0.5) * (isBoss ? 1.4 : 0.7)
      );
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * (isBoss ? 6.5 : 3.8),
        1.5 + Math.random() * (isBoss ? 5.0 : 3.2),
        (Math.random() - 0.5) * (isBoss ? 6.5 : 3.8)
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9
      );
      group.add(mesh);
      shards.push({ mesh, vel, rotVel, mat });
    }

    const light = new THREE.PointLight(0x38bdf8, isBoss ? 10 : 5, isBoss ? 14 : 7);
    group.add(light);
    this.scene.add(group);

    this.effects.push({
      mesh: group,
      age: 0,
      duration: isBoss ? 1.5 : 0.95,
      update: (t, dt) => {
        light.intensity = (isBoss ? 10 : 5) * (1 - t);
        for (const s of shards) {
          s.mesh.position.addScaledVector(s.vel, dt);
          s.vel.multiplyScalar(0.96);
          s.mesh.rotation.x += s.rotVel.x * dt;
          s.mesh.rotation.y += s.rotVel.y * dt;
          s.mesh.rotation.z += s.rotVel.z * dt;
          s.mat.opacity = Math.max(0, 1 - t * t);
          s.mesh.scale.setScalar(Math.max(0.05, 1 - t * 0.7));
        }
      },
    });
  }

  /**
   * Cria um telegraph 3D no chão (âmbar = bloqueável/aparável, carmesim = indefensável).
   * Retorna handle com updateProgress(0..1) e dispose().
   */
  createGroundTelegraph(
    pos: THREE.Vector3,
    radius: number,
    variant: 'amber' | 'crimson'
  ): { updateProgress: (p: number) => void; setPosition: (p: THREE.Vector3) => void; dispose: () => void } {
    const color = variant === 'amber' ? 0xf59e0b : 0xef4444;
    const group = new THREE.Group();
    group.position.set(pos.x, 0.06, pos.z);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.14, radius, 36),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;

    const fillDisc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 36),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    fillDisc.rotation.x = -Math.PI / 2;
    fillDisc.scale.setScalar(0.05);

    group.add(outerRing, fillDisc);
    this.scene.add(group);

    return {
      updateProgress: (p: number) => {
        const clamped = THREE.MathUtils.clamp(p, 0.05, 1);
        fillDisc.scale.setScalar(clamped);
        (fillDisc.material as THREE.MeshBasicMaterial).opacity = 0.16 + clamped * 0.34;
      },
      setPosition: (p: THREE.Vector3) => {
        group.position.set(p.x, 0.06, p.z);
      },
      dispose: () => {
        this.scene.remove(group);
        outerRing.geometry.dispose();
        (outerRing.material as THREE.Material).dispose();
        fillDisc.geometry.dispose();
        (fillDisc.material as THREE.Material).dispose();
      },
    };
  }

  spawnFloatingText(
    worldPos: THREE.Vector3,
    text: string,
    style: 'normal' | 'crit' | 'parry' | 'heal' | 'enemy'
  ): void {
    const el = document.createElement('div');
    const colorMap = {
      normal: '#f8fafc',
      crit: '#fde047',
      parry: '#22d3ee',
      heal: '#34d399',
      enemy: '#f87171',
    };
    const sizeMap = {
      normal: '18px',
      crit: '25px',
      parry: '24px',
      heal: '19px',
      enemy: '20px',
    };
    el.textContent = text;
    el.style.cssText = `
      position:absolute;
      left:0;top:0;
      transform:translate(-50%,-50%);
      font-weight:900;
      font-size:${sizeMap[style]};
      color:${colorMap[style]};
      text-shadow:0 2px 10px rgba(0,0,0,0.9), 0 0 12px ${colorMap[style]}66;
      letter-spacing:0.6px;
      white-space:nowrap;
      will-change:transform,opacity;
    `;
    this.overlayRoot.appendChild(el);
    this.floatingNumbers.push({
      el,
      worldPos: worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.8, (Math.random() - 0.5) * 0.5)),
      age: 0,
      duration: 0.9,
    });
  }

  update(dt: number, camera: THREE.PerspectiveCamera, viewportW: number, viewportH: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      if (!fx) continue;
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      fx.update(t, dt);
      if (fx.age >= fx.duration) {
        this.scene.remove(fx.mesh);
        this.effects.splice(i, 1);
      }
    }

    const projected = new THREE.Vector3();
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      const fn = this.floatingNumbers[i];
      if (!fn) continue;
      fn.age += dt;
      fn.worldPos.y += dt * 1.45;
      const t = Math.min(1, fn.age / fn.duration);
      projected.copy(fn.worldPos).project(camera);
      if (projected.z > 1) {
        fn.el.style.opacity = '0';
      } else {
        const sx = (projected.x * 0.5 + 0.5) * viewportW;
        const sy = (-projected.y * 0.5 + 0.5) * viewportH;
        fn.el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%) scale(${1 + (1 - t) * 0.15})`;
        fn.el.style.opacity = `${Math.max(0, 1 - t * t)}`;
      }
      if (fn.age >= fn.duration) {
        fn.el.remove();
        this.floatingNumbers.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const fx of this.effects) this.scene.remove(fx.mesh);
    this.effects.length = 0;
    for (const fn of this.floatingNumbers) fn.el.remove();
    this.floatingNumbers.length = 0;
    this.overlayRoot.remove();
  }
}
