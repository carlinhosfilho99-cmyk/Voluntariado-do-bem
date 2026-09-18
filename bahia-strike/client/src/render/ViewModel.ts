import * as THREE from 'three';
import { getWeapon } from '@bahia/shared';

/**
 * Arma em primeira pessoa.
 *
 * IMPORTANTE (auditoria do tiro): este modelo e APENAS visual. O raio que
 * define o acerto sai do olho da camera, no servidor. A boca da arma existe
 * so para o rastro nascer de um lugar plausivel. Se o tiro nascesse de fato
 * aqui, mira e acerto discordariam sempre que a arma balanca.
 *
 * A arma e desenhada num PASSE PROPRIO, com cena e camera separadas e FOV
 * menor (50 contra 78 do mundo). Dois motivos, os dois verificados na tela:
 *  1. com o FOV do mundo a arma a 40cm do olho fica deformada e gigante;
 *  2. num passe separado ela nunca atravessa parede ao encostar num canto.
 */
export class ViewModel {
  readonly group = new THREE.Group();
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private weapons: THREE.Group[] = [];
  private current = -1;
  private bob = 0;
  private recoilOffset = 0;
  private reloadAngle = 0;
  private swayX = 0;
  private swayY = 0;
  private muzzle = new THREE.Object3D();
  private baseRotY = 0.05;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.01, 12);
    this.group.position.set(0.23, -0.2, -0.62);
    // Escala e leve giro para fora compensam a convergencia da perspectiva:
    // sem isso o cano "aponta" para a mira e a arma parece maior do que e.
    this.group.scale.setScalar(0.82);
    this.baseRotY = 0.05;
    this.scene.add(this.group);

    // A cena da arma tem iluminacao propria: ela nao ve as luzes do mundo.
    this.scene.add(new THREE.HemisphereLight(0xe8f2ff, 0x6a5c4a, 1.0));
    const key = new THREE.DirectionalLight(0xfff2da, 1.25);
    key.position.set(-0.6, 1, 0.8);
    this.scene.add(key);

    this.weapons = [this.buildPistol(), this.buildRifle(), this.buildShotgun()];
    for (const w of this.weapons) {
      w.visible = false;
      this.group.add(w);
    }
    this.group.add(this.muzzle);
    this.select(1);
  }

  private mat(color: number): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ color });
  }

  private buildPistol(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.26), this.mat(0x2f363d));
    body.position.set(0, 0, -0.1);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.15, 0.08), this.mat(0x4a3a2c));
    grip.position.set(0, -0.11, 0.02);
    grip.rotation.x = -0.22;
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.22), this.mat(0x6b757c));
    slide.position.set(0, 0.055, -0.11);
    g.add(body, grip, slide);
    return g;
  }

  private buildRifle(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.55), this.mat(0x333b42));
    body.position.set(0, 0, -0.18);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.3), this.mat(0x22282d));
    barrel.position.set(0, 0.012, -0.55);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.19, 0.1), this.mat(0x2a3138));
    mag.position.set(0, -0.13, -0.12);
    mag.rotation.x = 0.16;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.24), this.mat(0x5a4632));
    stock.position.set(0, -0.02, 0.18);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.3), this.mat(0x7c868d));
    rail.position.set(0, 0.07, -0.22);
    g.add(body, barrel, mag, stock, rail);
    return g;
  }

  private buildShotgun(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.62), this.mat(0x5a4027));
    body.position.set(0, 0, -0.2);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.42), this.mat(0x2b3138));
    barrel.position.set(0, 0.03, -0.6);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.16), this.mat(0x7a5535));
    pump.position.set(0, -0.03, -0.42);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.26), this.mat(0x6b4a2c));
    stock.position.set(0, -0.03, 0.2);
    g.add(body, barrel, pump, stock);
    return g;
  }

  select(slot: number): void {
    if (slot === this.current) return;
    this.current = slot;
    this.weapons.forEach((w, i) => {
      w.visible = i === slot;
    });
    const len = slot === 0 ? 0.24 : slot === 1 ? 0.72 : 0.82;
    this.muzzle.position.set(0, 0.02, -len);
    // Saque: a arma entra de baixo.
    this.reloadAngle = 0.9;
  }

  kick(): void {
    const w = getWeapon(this.current);
    this.recoilOffset = Math.min(0.12, 0.035 + w.recoil * 1.6);
  }

  /**
   * Boca da arma convertida para coordenadas do MUNDO.
   *
   * A arma vive no espaco da camera (cena separada). O rastro vive no mundo.
   * Sem esta conversao o rastro nasceria na origem do mapa.
   */
  muzzleWorld(worldCamera: THREE.PerspectiveCamera, target: THREE.Vector3): THREE.Vector3 {
    this.muzzle.updateWorldMatrix(true, false);
    target.setFromMatrixPosition(this.muzzle.matrixWorld);
    // A camera da arma esta na origem olhando para -Z, entao a posicao local
    // ja e espaco de camera: basta aplicar a matriz da camera do mundo.
    return target.applyMatrix4(worldCamera.matrixWorld);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Passe proprio, por cima do mundo, com o depth buffer limpo. */
  render(renderer: THREE.WebGLRenderer): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }

  update(dt: number, speed: number, reloading: boolean, mouseDx: number, mouseDy: number): void {
    // Balanco de passo proporcional a velocidade.
    this.bob += dt * Math.min(speed, 8) * 1.9;
    const bobX = Math.cos(this.bob) * Math.min(0.02, speed * 0.0035);
    const bobY = Math.abs(Math.sin(this.bob)) * Math.min(0.018, speed * 0.003);

    // Sway: a arma "fica para tras" quando a mira gira rapido.
    this.swayX += (-mouseDx * 0.02 - this.swayX) * Math.min(1, dt * 10);
    this.swayY += (-mouseDy * 0.02 - this.swayY) * Math.min(1, dt * 10);
    this.swayX = clamp(this.swayX, -0.05, 0.05);
    this.swayY = clamp(this.swayY, -0.05, 0.05);

    const alvoReload = reloading ? 0.75 : 0;
    this.reloadAngle += (alvoReload - this.reloadAngle) * Math.min(1, dt * 8);
    this.recoilOffset *= Math.max(0, 1 - dt * 11);

    this.group.position.set(
      0.23 + bobX + this.swayX,
      -0.2 - bobY + this.swayY - this.reloadAngle * 0.12,
      -0.62 + this.recoilOffset,
    );
    this.group.rotation.set(
      this.reloadAngle * 0.7 - this.recoilOffset * 1.2,
      this.baseRotY + this.reloadAngle * 0.35,
      0,
    );
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
