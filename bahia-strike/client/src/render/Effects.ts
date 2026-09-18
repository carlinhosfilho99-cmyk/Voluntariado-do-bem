import * as THREE from 'three';
import type { Vec3 } from '@bahia/shared';

interface Tracer {
  mesh: THREE.Mesh;
  life: number;
  total: number;
}

interface Particle {
  mesh: THREE.Mesh;
  life: number;
  total: number;
  vel: THREE.Vector3;
  gravity: number;
}

/**
 * Efeitos de combate: rastro, impacto, fagulha e sangue.
 *
 * Tudo vem de um pool fixo. Criar mesh por disparo geraria coleta de lixo no
 * meio do tiroteio, que aparece como engasgo justamente na hora errada.
 */
export class Effects {
  private tracers: Tracer[] = [];
  private particles: Particle[] = [];
  private tracerPool: THREE.Mesh[] = [];
  private particlePool: THREE.Mesh[] = [];

  private readonly tracerMat = new THREE.MeshBasicMaterial({
    color: 0xffe9a8,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  private readonly sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffc14d,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  private readonly bloodMat = new THREE.MeshBasicMaterial({
    color: 0xc0392b,
    transparent: true,
    depthWrite: false,
  });
  private readonly flashMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b8,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  private flash: THREE.Mesh;
  private flashLife = 0;

  constructor(scene: THREE.Scene) {
    const tracerGeo = new THREE.BoxGeometry(0.035, 0.035, 1);
    for (let i = 0; i < 40; i++) {
      const mesh = new THREE.Mesh(tracerGeo, this.tracerMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.tracerPool.push(mesh);
    }
    const partGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
    for (let i = 0; i < 90; i++) {
      const mesh = new THREE.Mesh(partGeo, this.sparkMat);
      mesh.visible = false;
      scene.add(mesh);
      this.particlePool.push(mesh);
    }
    this.flash = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), this.flashMat);
    this.flash.visible = false;
    scene.add(this.flash);
  }

  /** Rastro do projetil, da boca da arma ate o ponto final AUTORITATIVO. */
  tracer(from: Vec3, to: Vec3): void {
    const mesh = this.tracerPool.pop();
    if (!mesh) return;
    const a = new THREE.Vector3(from.x, from.y, from.z);
    const b = new THREE.Vector3(to.x, to.y, to.z);
    const dist = a.distanceTo(b);
    if (dist < 0.05) {
      this.tracerPool.push(mesh);
      return;
    }
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.lookAt(b);
    mesh.scale.set(1, 1, dist);
    mesh.visible = true;
    (mesh.material as THREE.Material).opacity = 0.9;
    this.tracers.push({ mesh, life: 0.07, total: 0.07 });
  }

  impact(at: Vec3, hitPlayer: boolean): void {
    const count = hitPlayer ? 7 : 5;
    for (let i = 0; i < count; i++) {
      const mesh = this.particlePool.pop();
      if (!mesh) return;
      mesh.material = hitPlayer ? this.bloodMat : this.sparkMat;
      mesh.position.set(at.x, at.y, at.z);
      mesh.scale.setScalar(hitPlayer ? 0.9 : 0.6 + Math.random() * 0.8);
      mesh.visible = true;
      this.particles.push({
        mesh,
        life: 0.35,
        total: 0.35,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 3.4,
          Math.random() * 2.6 + 0.6,
          (Math.random() - 0.5) * 3.4,
        ),
        gravity: hitPlayer ? -7 : -11,
      });
    }
  }

  muzzleFlash(at: THREE.Vector3): void {
    this.flash.position.copy(at);
    this.flash.visible = true;
    this.flash.scale.setScalar(0.8 + Math.random() * 0.6);
    this.flashLife = 0.045;
  }

  update(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.visible = false;
        this.tracerPool.push(t.mesh);
        this.tracers.splice(i, 1);
        continue;
      }
      (t.mesh.material as THREE.Material).opacity = 0.9 * (t.life / t.total);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.particlePool.push(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.multiplyScalar(1 - dt * 1.6);
    }

    if (this.flashLife > 0) {
      this.flashLife -= dt;
      if (this.flashLife <= 0) this.flash.visible = false;
    }
  }

  dispose(): void {
    for (const m of [...this.tracerPool, ...this.particlePool, this.flash]) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    this.tracerMat.dispose();
    this.sparkMat.dispose();
    this.bloodMat.dispose();
    this.flashMat.dispose();
  }
}
