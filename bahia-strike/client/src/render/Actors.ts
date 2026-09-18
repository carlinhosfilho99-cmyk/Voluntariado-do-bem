import * as THREE from 'three';
import { GAME, HITBOX, type Vec3 } from '@bahia/shared';

/**
 * Boneco do adversario.
 *
 * O modelo e construido nas MESMAS medidas das hitboxes do servidor (pernas ate
 * 0.9, tronco ate 1.55, cabeca ate 1.8, raio 0.42). Se o desenho fosse maior ou
 * menor que a hitbox, o jogador acertaria o que ve e nao levaria dano - ou o
 * contrario, que e pior.
 */
export class PlayerActor {
  readonly group = new THREE.Group();
  private head: THREE.Mesh;
  private torso: THREE.Mesh;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private nameplate: THREE.Sprite;
  private hitboxHelper = new THREE.Group();
  private walkCycle = 0;
  private materials: THREE.MeshLambertMaterial[] = [];

  constructor(name: string, primary = 0x4f9ec4, secondary = 0xf2b134) {
    const skin = new THREE.MeshLambertMaterial({ color: 0x8d6244 });
    const shirt = new THREE.MeshLambertMaterial({ color: primary });
    const pants = new THREE.MeshLambertMaterial({ color: 0x33404a });
    const cap = new THREE.MeshLambertMaterial({ color: secondary });
    this.materials = [skin, shirt, pants, cap];

    const W = HITBOX.HALF_WIDTH * 2;

    this.torso = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.62, W * 0.55), shirt);
    this.torso.position.y = 1.21;

    this.head = new THREE.Mesh(
      new THREE.BoxGeometry(HITBOX.HEAD_HALF_WIDTH * 2, 0.25, HITBOX.HEAD_HALF_WIDTH * 2),
      skin,
    );
    this.head.position.y = 1.675;

    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.46), cap);
    brim.position.y = 1.79;

    const legGeo = new THREE.BoxGeometry(W * 0.34, 0.9, W * 0.4);
    this.legL = new THREE.Mesh(legGeo, pants);
    this.legR = new THREE.Mesh(legGeo, pants);
    this.legL.position.set(-W * 0.22, 0.45, 0);
    this.legR.position.set(W * 0.22, 0.45, 0);

    const armGeo = new THREE.BoxGeometry(W * 0.22, 0.55, W * 0.24);
    this.armL = new THREE.Mesh(armGeo, shirt);
    this.armR = new THREE.Mesh(armGeo, shirt);
    this.armL.position.set(-W * 0.54, 1.24, 0);
    this.armR.position.set(W * 0.54, 1.24, 0);

    // Arma na mao, para o adversario ser lido como armado a distancia.
    const gun = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.13, 0.75),
      new THREE.MeshLambertMaterial({ color: 0x2a3138 }),
    );
    gun.position.set(W * 0.54, 1.18, -0.42);

    this.group.add(this.torso, this.head, brim, this.legL, this.legR, this.armL, this.armR, gun);
    for (const child of this.group.children) {
      (child as THREE.Mesh).castShadow = true;
    }

    this.nameplate = makeNameplate(name);
    this.nameplate.position.y = 2.15;
    this.group.add(this.nameplate);

    this.buildHitboxHelper();
    this.group.add(this.hitboxHelper);
    this.hitboxHelper.visible = false;
  }

  private buildHitboxHelper(): void {
    const parts: Array<[number, number, number, number]> = [
      [0, HITBOX.LEGS_TOP, HITBOX.HALF_WIDTH, 0x3fa9f5],
      [HITBOX.LEGS_TOP, HITBOX.TORSO_TOP, HITBOX.HALF_WIDTH, 0x7ed321],
      [HITBOX.TORSO_TOP, HITBOX.HEAD_TOP, HITBOX.HEAD_HALF_WIDTH, 0xff4d4d],
    ];
    for (const [y0, y1, hw, color] of parts) {
      const box = new THREE.Box3(
        new THREE.Vector3(-hw, y0, -hw),
        new THREE.Vector3(hw, y1, hw),
      );
      const helper = new THREE.Box3Helper(box, new THREE.Color(color));
      this.hitboxHelper.add(helper);
    }
  }

  setDebug(visible: boolean): void {
    this.hitboxHelper.visible = visible;
  }

  update(pos: Vec3, yaw: number, speed: number, alive: boolean, dt: number): void {
    this.group.position.set(pos.x, pos.y, pos.z);
    this.group.rotation.y = yaw;
    this.group.visible = true;

    if (!alive) {
      // Caido: o corpo fica no chao, mas sem hitbox (o servidor ja o marcou morto).
      this.group.rotation.x = -Math.PI / 2.1;
      this.group.position.y = pos.y + 0.25;
      this.nameplate.visible = false;
      this.hitboxHelper.visible = false;
      return;
    }
    this.group.rotation.x = 0;
    this.nameplate.visible = true;

    // Animacao de caminhada proporcional a velocidade real recebida do servidor.
    this.walkCycle += dt * Math.min(speed, GAME.PLAYER.SPRINT_SPEED) * 2.4;
    const swing = Math.sin(this.walkCycle) * Math.min(0.6, speed * 0.09);
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.armL.rotation.x = -swing * 0.7;
    this.armR.rotation.x = swing * 0.35;
    this.torso.position.y = 1.21 + Math.abs(Math.sin(this.walkCycle)) * 0.02;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    for (const m of this.materials) m.dispose();
    this.nameplate.material.map?.dispose();
    this.nameplate.material.dispose();
  }
}

function makeNameplate(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(12, 20, 28, 0.62)';
  roundRect(ctx, 6, 10, 244, 44, 10);
  ctx.fill();
  ctx.fillStyle = '#f4efe3';
  ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 128, 33, 230);
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }),
  );
  sprite.scale.set(1.5, 0.375, 1);
  return sprite;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
