import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CENTRO_ANTIGO, GAME, type MapBox, type Vec3 } from '@bahia/shared';
import type { Quality } from '../game/Settings.js';

/**
 * CENTRO ANTIGO em Three.js.
 *
 * Decisao de performance: toda a geometria estatica vira UM unico mesh com
 * cores por vertice. Um casario inteiro custa 1 draw call em vez de ~90. O
 * preco e nao poder trocar material por predio - que nao faz falta no estilo
 * estilizado que o jogo adota.
 *
 * A geometria de colisao e a de desenho saem da MESMA fonte (CENTRO_ANTIGO),
 * entao e impossivel existir parede que se ve e nao bloqueia, ou o contrario.
 */
export class WorldRenderer {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;

  private sun: THREE.DirectionalLight;
  private propsGroup = new THREE.Group();
  private seaMaterial: THREE.MeshBasicMaterial | null = null;
  private seaTexture: THREE.Texture | null = null;
  private quality: Quality = 'media';

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality !== 'baixa',
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x8fc4dd);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(
      GAME.CAMERA.FOV,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.06,
      600,
    );

    this.scene.fog = new THREE.Fog(0xbcd8e4, 60, 260);

    const hemi = new THREE.HemisphereLight(0xdfefff, 0x9a8460, 1.05);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff0cf, 1.45);
    this.sun.position.set(-48, 70, -34);
    this.sun.target.position.set(0, 0, 0);
    this.scene.add(this.sun, this.sun.target);

    this.buildSky();
    this.buildGround();
    this.buildStatic();
    this.buildProps();
    this.buildSigns();
    this.buildHorizon();
    this.scene.add(this.propsGroup);

    this.setQuality(quality);
    this.resize();
  }

  // ------------------------------------------------------------------ ceu/mar

  private buildSky(): void {
    const geo = new THREE.SphereGeometry(400, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        alto: { value: new THREE.Color(0x2f7fb5) },
        meio: { value: new THREE.Color(0x8fc9e2) },
        baixo: { value: new THREE.Color(0xf6dcb4) },
      },
      vertexShader: `
        varying float h;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          h = normalize(world.xyz).y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 alto; uniform vec3 meio; uniform vec3 baixo;
        varying float h;
        void main() {
          float t = clamp(h * 1.15 + 0.12, 0.0, 1.0);
          vec3 cor = t < 0.5 ? mix(baixo, meio, t * 2.0) : mix(meio, alto, (t - 0.5) * 2.0);
          gl_FragColor = vec4(cor, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.frustumCulled = false;
    this.scene.add(sky);

    // Mar ao norte, alem da mureta. Puramente visual: o jogador nunca chega la.
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, '#1f6f8f');
    grad.addColorStop(0.5, '#2e91ad');
    grad.addColorStop(1, '#49b3c4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#d8f2f6';
    for (let i = 0; i < 26; i++) {
      ctx.fillRect(Math.random() * 64, Math.random() * 64, 6 + Math.random() * 10, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(24, 12);
    this.seaTexture = tex;
    this.seaMaterial = new THREE.MeshBasicMaterial({ map: tex, fog: true });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 420), this.seaMaterial);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -1.2, -240);
    this.scene.add(sea);
  }

  private buildHorizon(): void {
    // Silhuetas distantes: ilha ao norte, cidade baixa ao sul. Sem colisao.
    const geos: THREE.BufferGeometry[] = [];
    const island = (x: number, z: number, w: number, h: number, d: number, color: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, h / 2 - 1, z);
      geos.push(paint(g, color));
    };
    island(-120, -180, 150, 26, 60, 0x4d7a72);
    island(60, -210, 190, 34, 70, 0x456e68);
    for (let i = 0; i < 16; i++) {
      const x = -180 + i * 24 + (i % 3) * 7;
      island(x, 120 + (i % 4) * 18, 16 + (i % 5) * 6, 12 + (i % 6) * 7, 16, i % 2 ? 0xa8a090 : 0xbdb4a2);
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  // ------------------------------------------------------------------ chao

  private buildGround(): void {
    // Calcada portuguesa estilizada, gerada em canvas (sem asset externo).
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#e6ddc9';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#3d4a52';
    ctx.lineWidth = 12;
    for (let i = -1; i < 5; i++) {
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const y = i * 64 + Math.sin((x / size) * Math.PI * 4) * 22 + 32;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#6b6152';
    for (let i = 0; i < 160; i++) {
      ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(24, 20);
    tex.anisotropy = 4;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(68, 56),
      new THREE.MeshLambertMaterial({ map: tex }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0.002, 0);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  // -------------------------------------------------------------- geometria

  private buildStatic(): void {
    const geos: THREE.BufferGeometry[] = [];
    for (const box of CENTRO_ANTIGO.boxes) {
      if (box.kind === 'ground') continue; // o chao ja tem mesh proprio texturizado
      const tint = varyColor(box.color, box.id);
      geos.push(paint(boxGeo(box.min, box.max), tint));

      if (box.kind === 'building' || box.kind === 'wall') {
        this.decorateFacade(geos, box);
      }
      if (box.kind === 'building' || box.kind === 'terrace') {
        // Faixa de telha no topo, transbordando um pouco - cara de casario.
        const accent = box.accent ?? 0x9c4b32;
        const y = box.max.y;
        geos.push(
          paint(
            boxGeo(
              { x: box.min.x - 0.3, y: y - 0.35, z: box.min.z - 0.3 },
              { x: box.max.x + 0.3, y: y + 0.18, z: box.max.z + 0.3 },
            ),
            accent,
          ),
        );
      }
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) return;
    merged.computeVertexNormals();
    const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'centro-antigo';
    this.scene.add(mesh);
  }

  /** Janelas, portas e barrado nas fachadas - identidade sem custo de draw call. */
  private decorateFacade(geos: THREE.BufferGeometry[], box: MapBox): void {
    const height = box.max.y - box.min.y;
    if (height < 3) return;
    const faces: Array<{ axis: 'x' | 'z'; at: number; dir: number }> = [
      { axis: 'z', at: box.min.z, dir: -1 },
      { axis: 'z', at: box.max.z, dir: 1 },
      { axis: 'x', at: box.min.x, dir: -1 },
      { axis: 'x', at: box.max.x, dir: 1 },
    ];
    const JANELA_W = 0.85;
    const JANELA_H = 1.25;
    const PASSO = 2.6;
    const seed = hash(box.id);

    for (const face of faces) {
      const along = face.axis === 'z' ? ('x' as const) : ('z' as const);
      const start = box.min[along] + 1.2;
      const end = box.max[along] - 1.2;
      if (end - start < JANELA_W) continue;

      for (let floor = 0; floor * 3.1 + 1.5 + JANELA_H < height; floor++) {
        const y = box.min.y + 1.5 + floor * 3.1;
        let idx = 0;
        for (let p = start; p <= end; p += PASSO, idx++) {
          const r = rand(seed + floor * 31 + idx * 7 + (face.dir + 2) * 101);
          const moldura = r > 0.75 ? 0xf1e7d4 : 0xe3d7c0;
          const vidro = r > 0.55 ? 0x2b3c4a : 0x35506b;
          const a: Vec3 = { x: 0, y, z: 0 };
          const b: Vec3 = { x: 0, y: y + JANELA_H, z: 0 };
          a[along] = p;
          b[along] = p + JANELA_W;
          a[face.axis] = face.at + (face.dir > 0 ? -0.02 : -0.08);
          b[face.axis] = face.at + (face.dir > 0 ? 0.08 : 0.02);
          // moldura um pouco maior por tras do vidro
          geos.push(
            paint(
              boxGeo(
                { ...a, y: a.y - 0.12, [along]: a[along] - 0.12 } as Vec3,
                { ...b, y: b.y + 0.12, [along]: b[along] + 0.12 } as Vec3,
              ),
              moldura,
            ),
          );
          geos.push(paint(boxGeo(a, b), vidro));
        }
      }

      // Porta no termeo, no meio da fachada.
      if (height >= 5) {
        const mid = (box.min[along] + box.max[along]) / 2;
        const a: Vec3 = { x: 0, y: box.min.y, z: 0 };
        const b: Vec3 = { x: 0, y: box.min.y + 2.2, z: 0 };
        a[along] = mid - 0.6;
        b[along] = mid + 0.6;
        a[face.axis] = face.at + (face.dir > 0 ? -0.02 : -0.1);
        b[face.axis] = face.at + (face.dir > 0 ? 0.1 : 0.02);
        geos.push(paint(boxGeo(a, b), 0x7a4a2d));
      }
    }
  }

  private buildProps(): void {
    const geos: THREE.BufferGeometry[] = [];
    for (const prop of CENTRO_ANTIGO.props) {
      switch (prop.kind) {
        case 'palm':
          geos.push(...palmGeometry(prop.pos, prop.rot, prop.scale));
          break;
        case 'post':
          geos.push(...postGeometry(prop.pos));
          break;
        case 'bench':
          geos.push(...benchGeometry(prop.pos, prop.rot));
          break;
        case 'laundry':
          geos.push(...laundryGeometry(prop.pos));
          break;
        case 'bunting':
          geos.push(...buntingGeometry(prop.pos));
          break;
        default:
          break;
      }
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) return;
    merged.computeVertexNormals();
    const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.name = 'props';
    this.propsGroup.add(mesh);
  }

  private buildSigns(): void {
    for (const prop of CENTRO_ANTIGO.props) {
      if (prop.kind !== 'sign' || !prop.text) continue;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      const bg = `#${(prop.color ?? 0xe8b44a).toString(16).padStart(6, '0')}`;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 504, 120);
      ctx.fillStyle = '#1d1209';
      ctx.font = 'bold 54px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const text = prop.text.length > 20 ? `${prop.text.slice(0, 19)}.` : prop.text;
      ctx.fillText(text, 256, 68, 480);

      const tex = new THREE.CanvasTexture(canvas);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4 * prop.scale, 0.85 * prop.scale),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
      );
      mesh.position.set(prop.pos.x, prop.pos.y, prop.pos.z);
      mesh.rotation.y = prop.rot;
      this.propsGroup.add(mesh);
    }
  }

  // --------------------------------------------------------------- qualidade

  setQuality(quality: Quality): void {
    this.quality = quality;
    const dpr = window.devicePixelRatio || 1;
    if (quality === 'baixa') {
      this.renderer.setPixelRatio(Math.min(1, dpr));
      this.renderer.shadowMap.enabled = false;
      this.propsGroup.visible = false;
      this.scene.fog = new THREE.Fog(0xbcd8e4, 40, 150);
    } else if (quality === 'media') {
      this.renderer.setPixelRatio(Math.min(1.5, dpr));
      this.renderer.shadowMap.enabled = true;
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(1024, 1024);
      this.propsGroup.visible = true;
      this.scene.fog = new THREE.Fog(0xbcd8e4, 60, 240);
    } else {
      this.renderer.setPixelRatio(Math.min(2, dpr));
      this.renderer.shadowMap.enabled = true;
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      this.propsGroup.visible = true;
      this.scene.fog = new THREE.Fog(0xbcd8e4, 90, 320);
    }
    const cam = this.sun.shadow.camera;
    cam.left = -45;
    cam.right = 45;
    cam.top = 45;
    cam.bottom = -45;
    cam.near = 1;
    cam.far = 190;
    cam.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0008;
    this.renderer.shadowMap.needsUpdate = true;
  }

  get currentQuality(): Quality {
    return this.quality;
  }

  resize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    if (this.seaTexture) {
      this.seaTexture.offset.x += dt * 0.012;
      this.seaTexture.offset.y += dt * 0.004;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}

// ------------------------------------------------------------------ util

function boxGeo(min: Vec3, max: Vec3): THREE.BufferGeometry {
  const w = Math.max(0.001, max.x - min.x);
  const h = Math.max(0.001, max.y - min.y);
  const d = Math.max(0.001, max.z - min.z);
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  return g;
}

/** Aplica cor por vertice para que tudo caiba num material so. */
function paint(geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rand(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Varia levemente a cor por predio: casario colorido, nao parede repetida. */
function varyColor(color: number, id: string): number {
  const c = new THREE.Color(color);
  const r = rand(hash(id));
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(
    (hsl.h + (r - 0.5) * 0.045 + 1) % 1,
    Math.min(1, hsl.s * (0.86 + r * 0.3)),
    Math.min(0.96, hsl.l * (0.9 + r * 0.22)),
  );
  return c.getHex();
}

function palmGeometry(pos: Vec3, rot: number, scale: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const h = 4.4 * scale;
  const trunk = new THREE.CylinderGeometry(0.13 * scale, 0.2 * scale, h, 6);
  trunk.translate(0, h / 2, 0);
  trunk.rotateZ(Math.sin(rot) * 0.06);
  trunk.translate(pos.x, pos.y, pos.z);
  out.push(paint(trunk, 0x8a6a45));
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.ConeGeometry(0.34 * scale, 2.5 * scale, 4);
    leaf.scale(1, 1, 0.28);
    leaf.rotateX(Math.PI / 2.1);
    leaf.rotateZ(0.35);
    leaf.rotateY(rot + (i / 7) * Math.PI * 2);
    leaf.translate(pos.x, pos.y + h - 0.18 * scale, pos.z);
    out.push(paint(leaf, i % 2 ? 0x4f8a4a : 0x5f9e57));
  }
  const coco = new THREE.SphereGeometry(0.22 * scale, 6, 5);
  coco.translate(pos.x, pos.y + h - 0.35 * scale, pos.z);
  out.push(paint(coco, 0x6b5533));
  return out;
}

function postGeometry(pos: Vec3): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const pole = new THREE.CylinderGeometry(0.08, 0.1, 4.2, 6);
  pole.translate(pos.x, pos.y + 2.1, pos.z);
  out.push(paint(pole, 0x3f4a50));
  const arm = new THREE.BoxGeometry(0.7, 0.1, 0.1);
  arm.translate(pos.x + 0.3, pos.y + 4.1, pos.z);
  out.push(paint(arm, 0x3f4a50));
  const lamp = new THREE.BoxGeometry(0.42, 0.22, 0.32);
  lamp.translate(pos.x + 0.6, pos.y + 3.98, pos.z);
  out.push(paint(lamp, 0xf6e7b8));
  return out;
}

function benchGeometry(pos: Vec3, rot: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const seat = new THREE.BoxGeometry(1.8, 0.12, 0.5);
  seat.translate(0, 0.45, 0);
  const back = new THREE.BoxGeometry(1.8, 0.5, 0.1);
  back.translate(0, 0.72, -0.2);
  for (const g of [seat, back]) {
    g.rotateY(rot);
    g.translate(pos.x, pos.y, pos.z);
    out.push(paint(g, 0x7a5636));
  }
  for (const dx of [-0.75, 0.75]) {
    const leg = new THREE.BoxGeometry(0.12, 0.45, 0.45);
    leg.translate(dx, 0.22, 0);
    leg.rotateY(rot);
    leg.translate(pos.x, pos.y, pos.z);
    out.push(paint(leg, 0x40474b));
  }
  return out;
}

function laundryGeometry(pos: Vec3): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const line = new THREE.BoxGeometry(5.6, 0.04, 0.04);
  line.translate(pos.x, pos.y, pos.z);
  out.push(paint(line, 0xd8cfbb));
  const cores = [0xe05c5c, 0x5ba2d0, 0xf2c04b, 0xe8e2d4, 0x74b26a];
  for (let i = 0; i < 6; i++) {
    const roupa = new THREE.BoxGeometry(0.5, 0.75, 0.04);
    roupa.translate(pos.x - 2.2 + i * 0.85, pos.y - 0.42, pos.z);
    out.push(paint(roupa, cores[i % cores.length]));
  }
  return out;
}

function buntingGeometry(pos: Vec3): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const cores = [0xf2b134, 0xd9736f, 0x5b8fb0, 0x6f9e70, 0xf4efe3];
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const x = pos.x - 9 + t * 18;
    const sag = Math.sin(t * Math.PI) * 0.9;
    const flag = new THREE.ConeGeometry(0.22, 0.4, 3);
    flag.rotateX(Math.PI);
    flag.translate(x, pos.y - sag, pos.z);
    out.push(paint(flag, cores[i % cores.length]));
  }
  return out;
}
