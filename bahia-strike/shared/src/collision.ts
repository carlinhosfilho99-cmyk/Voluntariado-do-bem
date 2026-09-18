import type { Vec3 } from './types.js';
import type { MapBox } from './map.js';

export interface AABB {
  min: Vec3;
  max: Vec3;
}

const EPS = 1e-3;

export function playerAABB(pos: Vec3, radius: number, height: number): AABB {
  return {
    min: { x: pos.x - radius, y: pos.y, z: pos.z - radius },
    max: { x: pos.x + radius, y: pos.y + height, z: pos.z + radius },
  };
}

export function overlaps(a: AABB, b: AABB): boolean {
  return (
    a.min.x < b.max.x &&
    a.max.x > b.min.x &&
    a.min.y < b.max.y &&
    a.max.y > b.min.y &&
    a.min.z < b.max.z &&
    a.max.z > b.min.z
  );
}

/**
 * Indice espacial simples (grid 2D em XZ). Sem ele, cada tick de cada jogador
 * varreria ~90 boxes; com ele, ~6. Importa porque o servidor roda 60Hz por sala.
 */
export class CollisionWorld {
  readonly boxes: MapBox[];
  private readonly cell = 8;
  private readonly grid = new Map<string, MapBox[]>();

  constructor(boxes: MapBox[]) {
    this.boxes = boxes.filter((b) => b.solid);
    for (const b of this.boxes) {
      const x0 = Math.floor(b.min.x / this.cell);
      const x1 = Math.floor(b.max.x / this.cell);
      const z0 = Math.floor(b.min.z / this.cell);
      const z1 = Math.floor(b.max.z / this.cell);
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const key = `${x},${z}`;
          let list = this.grid.get(key);
          if (!list) this.grid.set(key, (list = []));
          list.push(b);
        }
      }
    }
  }

  /** Boxes potencialmente relevantes para uma AABB. */
  query(a: AABB, out: MapBox[] = []): MapBox[] {
    out.length = 0;
    const x0 = Math.floor(a.min.x / this.cell);
    const x1 = Math.floor(a.max.x / this.cell);
    const z0 = Math.floor(a.min.z / this.cell);
    const z1 = Math.floor(a.max.z / this.cell);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const list = this.grid.get(`${x},${z}`);
        if (!list) continue;
        for (const b of list) if (!out.includes(b)) out.push(b);
      }
    }
    return out;
  }

  anyOverlap(a: AABB): boolean {
    const near = this.query(a);
    for (const b of near) if (overlaps(a, b)) return true;
    return false;
  }
}

export interface RayHit {
  t: number;
  point: Vec3;
  box: MapBox;
}

/** Raycast contra uma AABB (metodo dos slabs). Retorna t de entrada ou null. */
export function rayAABB(origin: Vec3, dir: Vec3, box: AABB, maxDist: number): number | null {
  let tmin = 0;
  let tmax = maxDist;
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  const bmin = [box.min.x, box.min.y, box.min.z];
  const bmax = [box.max.x, box.max.y, box.max.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < bmin[i] || o[i] > bmax[i]) return null;
    } else {
      const inv = 1 / d[i];
      let t1 = (bmin[i] - o[i]) * inv;
      let t2 = (bmax[i] - o[i]) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

/** Primeiro box solido atingido pelo raio. E isto que impede "tiro atravessar parede". */
export function raycastWorld(
  world: CollisionWorld,
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
): RayHit | null {
  let best: RayHit | null = null;
  // Varredura linear: ~90 boxes, ~1us. Nao vale complicar com DDA aqui.
  for (const b of world.boxes) {
    const t = rayAABB(origin, dir, b, maxDist);
    if (t === null) continue;
    if (!best || t < best.t) {
      best = {
        t,
        point: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t },
        box: b,
      };
    }
  }
  return best;
}

export interface MoveResult {
  onGround: boolean;
  hitWall: boolean;
}

/**
 * Move a AABB do jogador resolvendo colisao eixo a eixo, com step-up para
 * escadas. Determinismo importa: cliente (predicao) e servidor (autoridade)
 * chamam exatamente esta funcao.
 */
export function moveWithCollision(
  world: CollisionWorld,
  pos: Vec3,
  vel: Vec3,
  dt: number,
  radius: number,
  height: number,
  stepHeight: number,
): MoveResult {
  const dx = vel.x * dt;
  const dy = vel.y * dt;
  const dz = vel.z * dt;

  // Sub-stepping: nenhum passo maior que meio raio, evitando tunelamento.
  const maxStep = radius * 0.5;
  const dist = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
  const steps = Math.min(16, Math.max(1, Math.ceil(dist / maxStep)));
  const sx = dx / steps;
  const sy = dy / steps;
  const sz = dz / steps;

  let onGround = false;
  let hitWall = false;

  for (let s = 0; s < steps; s++) {
    const startX = pos.x;
    const startY = pos.y;
    const startZ = pos.z;

    // --- horizontal ---
    const blockedX = resolveAxis(world, pos, 'x', sx, radius, height);
    const blockedZ = resolveAxis(world, pos, 'z', sz, radius, height);
    const flatProgress = Math.hypot(pos.x - startX, pos.z - startZ);

    // --- step-up (escadas / meio-fio) ---
    // So sobe degrau quem esta apoiado ou caindo. Sem isso, um jogador subindo
    // no ar seria "grudado" numa borda e perderia o pulo.
    let stepped = false;
    if ((blockedX || blockedZ) && stepHeight > 0 && vel.y <= 0.1) {
      const tryPos: Vec3 = { x: startX, y: startY + stepHeight, z: startZ };
      if (!world.anyOverlap(playerAABB(tryPos, radius, height))) {
        resolveAxis(world, tryPos, 'x', sx, radius, height);
        resolveAxis(world, tryPos, 'z', sz, radius, height);
        const stepProgress = Math.hypot(tryPos.x - startX, tryPos.z - startZ);
        if (stepProgress > flatProgress + 1e-4) {
          // Desce de volta ate encostar no degrau, para nao flutuar.
          let drop = stepHeight;
          while (drop > 0) {
            const d = Math.min(0.05, drop);
            tryPos.y -= d;
            if (world.anyOverlap(playerAABB(tryPos, radius, height))) {
              tryPos.y += d;
              break;
            }
            drop -= d;
          }
          pos.x = tryPos.x;
          pos.y = tryPos.y;
          pos.z = tryPos.z;
          if (vel.y < 0) vel.y = 0;
          onGround = true;
          stepped = true;
        }
      }
    }

    if (!stepped) {
      if (blockedX) {
        vel.x = 0;
        hitWall = true;
      }
      if (blockedZ) {
        vel.z = 0;
        hitWall = true;
      }
      // --- vertical ---
      const blockedY = resolveAxis(world, pos, 'y', sy, radius, height);
      if (blockedY) {
        if (sy <= 0) onGround = true;
        vel.y = 0;
      }
    }
  }

  // Sonda de chao: mantem onGround estavel ao andar em superficie plana.
  if (!onGround) {
    const probe = playerAABB({ x: pos.x, y: pos.y - 0.06, z: pos.z }, radius, height);
    probe.max.y = pos.y; // so a fatia abaixo dos pes
    if (world.anyOverlap(probe)) onGround = true;
  }

  return { onGround, hitWall };
}

/** Move um eixo e empurra para fora de qualquer box penetrado. Retorna true se bloqueou. */
function resolveAxis(
  world: CollisionWorld,
  pos: Vec3,
  axis: 'x' | 'y' | 'z',
  delta: number,
  radius: number,
  height: number,
): boolean {
  if (delta === 0) return false;
  pos[axis] += delta;
  let blocked = false;
  const near = world.query(playerAABB(pos, radius, height));
  for (let iter = 0; iter < 4; iter++) {
    let touched = false;
    const a = playerAABB(pos, radius, height);
    for (const b of near) {
      if (!overlaps(a, b)) continue;
      touched = true;
      blocked = true;
      if (axis === 'y') {
        pos.y = delta > 0 ? b.min.y - height - EPS : b.max.y + EPS;
      } else {
        pos[axis] = delta > 0 ? b.min[axis] - radius - EPS : b.max[axis] + radius + EPS;
      }
      break;
    }
    if (!touched) break;
  }
  return blocked;
}

/**
 * Tira o jogador de dentro da geometria caso ele apareca preso (spawn ruim,
 * mudanca de mapa, bug). Sobe em passos ate achar espaco livre.
 */
export function unstick(world: CollisionWorld, pos: Vec3, radius: number, height: number): boolean {
  if (!world.anyOverlap(playerAABB(pos, radius, height))) return false;
  for (let lift = 0.1; lift <= 6; lift += 0.1) {
    const p = { x: pos.x, y: pos.y + lift, z: pos.z };
    if (!world.anyOverlap(playerAABB(p, radius, height))) {
      pos.y = p.y;
      return true;
    }
  }
  return false;
}
