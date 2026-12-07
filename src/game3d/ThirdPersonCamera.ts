import * as THREE from 'three';

export interface CameraObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

/**
 * Câmera 3ª Pessoa Livre estilo Dark Souls / Genshin / SAO:
 * - Controle de órbita suave pelo mouse (Pointer Lock ou arraste)
 * - Spring-arm com colisão contra paredes
 * - Lock-on suave mantendo herói + alvo enquadrados
 * - Camera Shake e FOV Kick dinâmico para impacto anime
 */
export class ThirdPersonCamera {
  readonly camera: THREE.PerspectiveCamera;
  yaw = Math.PI; // Olha inicialmente para +Z / norte da vila
  pitch = 0.34;
  distance = 6.2;
  private currentDistance = 6.2;
  private readonly minDistance = 3.2;
  private readonly maxDistance = 9.5;
  private readonly minPitch = 0.08;
  private readonly maxPitch = 1.15;

  private shakeTimer = 0;
  private shakeIntensity = 0;
  private baseFov = 58;
  private targetFov = 58;
  private readonly currentLookAt = new THREE.Vector3(0, 1.4, 0);
  private readonly desiredPos = new THREE.Vector3();

  private isPointerLocked = false;
  private isDraggingFallback = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.15, 220);
  }

  attachInput(domElement: HTMLElement, canCapture: () => boolean): () => void {
    const onPointerLockChange = (): void => {
      this.isPointerLocked = document.pointerLockElement === domElement;
    };

    const onMouseMove = (e: MouseEvent): void => {
      if (this.isPointerLocked) {
        this.yaw -= e.movementX * 0.0026;
        this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * 0.0022, this.minPitch, this.maxPitch);
      } else if (this.isDraggingFallback) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.yaw -= dx * 0.0055;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0045, this.minPitch, this.maxPitch);
      }
    };

    const onMouseDown = (e: MouseEvent): void => {
      if (!canCapture()) return;
      if (e.button === 0 && !this.isPointerLocked) {
        domElement.requestPointerLock?.();
      } else if (e.button === 1) {
        this.isDraggingFallback = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    };

    const onMouseUp = (e: MouseEvent): void => {
      if (e.button === 1) this.isDraggingFallback = false;
    };

    const onWheel = (e: WheelEvent): void => {
      if (!canCapture()) return;
      this.distance = THREE.MathUtils.clamp(this.distance + e.deltaY * 0.004, this.minDistance, this.maxDistance);
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousemove', onMouseMove);
    domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    domElement.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousemove', onMouseMove);
      domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      domElement.removeEventListener('wheel', onWheel);
    };
  }

  getPointerLocked(): boolean {
    return this.isPointerLocked;
  }

  releasePointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  triggerShake(intensity: number, durationSec = 0.22): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, durationSec);
  }

  setFovKick(fov: number): void {
    this.targetFov = fov;
  }

  /** Direção horizontal "frente" da câmera no plano XZ (para WASD relativo à câmera). */
  getForwardXZ(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  /** Direção horizontal "direita" da câmera no plano XZ. */
  getRightXZ(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    lockTargetPos: THREE.Vector3 | null,
    obstacles: CameraObstacleBox[]
  ): void {
    // Se travado em inimigo, orienta suavemente a câmera atrás do herói olhando para o alvo
    if (lockTargetPos) {
      const toTargetX = lockTargetPos.x - playerPos.x;
      const toTargetZ = lockTargetPos.z - playerPos.z;
      const desiredYaw = Math.atan2(-toTargetX, -toTargetZ);
      let diff = desiredYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 6.5);
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.34, Math.min(1, dt * 4));
    }

    const pivot = new THREE.Vector3(playerPos.x, playerPos.y + 1.55, playerPos.z);

    // Calcula ponto ideal atrás do personagem
    const cosP = Math.cos(this.pitch);
    const offsetX = Math.sin(this.yaw) * cosP;
    const offsetY = Math.sin(this.pitch);
    const offsetZ = Math.cos(this.yaw) * cosP;

    // Spring-arm simples contra caixas de parede para evitar clipping
    let safeDist = this.distance;
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const testDist = (this.distance * i) / steps;
      const tx = pivot.x + offsetX * testDist;
      const ty = pivot.y + offsetY * testDist;
      const tz = pivot.z + offsetZ * testDist;
      let hit = false;
      for (const box of obstacles) {
        if (
          tx > box.minX - 0.35 &&
          tx < box.maxX + 0.35 &&
          tz > box.minZ - 0.35 &&
          tz < box.maxZ + 0.35 &&
          ty < box.maxY + 0.2
        ) {
          hit = true;
          break;
        }
      }
      if (hit) {
        safeDist = Math.max(1.8, ((i - 1) / steps) * this.distance);
        break;
      }
    }

    this.currentDistance = THREE.MathUtils.lerp(this.currentDistance, safeDist, Math.min(1, dt * 14));
    this.desiredPos.set(
      pivot.x + offsetX * this.currentDistance,
      Math.max(0.7, pivot.y + offsetY * this.currentDistance),
      pivot.z + offsetZ * this.currentDistance
    );

    this.camera.position.lerp(this.desiredPos, Math.min(1, dt * 16));

    // LookAt suave (levemente deslocado para o alvo se lock-on estiver ativo)
    const targetLook = lockTargetPos
      ? new THREE.Vector3().lerpVectors(pivot, new THREE.Vector3(lockTargetPos.x, lockTargetPos.y + 1.1, lockTargetPos.z), 0.38)
      : pivot;
    this.currentLookAt.lerp(targetLook, Math.min(1, dt * 14));

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeIntensity * (this.shakeTimer > 0 ? 1 : 0);
      this.camera.position.x += (Math.random() - 0.5) * decay;
      this.camera.position.y += (Math.random() - 0.5) * decay;
      this.camera.position.z += (Math.random() - 0.5) * decay;
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }

    this.camera.lookAt(this.currentLookAt);

    // FOV suave
    this.targetFov = THREE.MathUtils.lerp(this.targetFov, this.baseFov, Math.min(1, dt * 6));
    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, Math.min(1, dt * 10));
      this.camera.updateProjectionMatrix();
    }
  }
}
