import { GAME, HITBOX } from './constants.js';
import { HitRegion, type Vec3 } from './types.js';
import { rayAABB, type AABB } from './collision.js';

export interface HitboxPart {
  region: HitRegion;
  box: AABB;
}

/**
 * Hitboxes empilhadas sobre os pes do jogador. Sao alinhadas aos eixos de
 * proposito: o jogador e um cilindro, entao girar a hitbox com o yaw so
 * introduziria assimetria injusta ("me acertou de costas e nao de frente").
 */
export function playerHitboxes(pos: Vec3): HitboxPart[] {
  const w = HITBOX.HALF_WIDTH;
  const hw = HITBOX.HEAD_HALF_WIDTH;
  return [
    {
      region: HitRegion.LEGS,
      box: {
        min: { x: pos.x - w, y: pos.y, z: pos.z - w },
        max: { x: pos.x + w, y: pos.y + HITBOX.LEGS_TOP, z: pos.z + w },
      },
    },
    {
      region: HitRegion.TORSO,
      box: {
        min: { x: pos.x - w, y: pos.y + HITBOX.LEGS_TOP, z: pos.z - w },
        max: { x: pos.x + w, y: pos.y + HITBOX.TORSO_TOP, z: pos.z + w },
      },
    },
    {
      region: HitRegion.HEAD,
      box: {
        min: { x: pos.x - hw, y: pos.y + HITBOX.TORSO_TOP, z: pos.z - hw },
        max: { x: pos.x + hw, y: pos.y + HITBOX.HEAD_TOP, z: pos.z + hw },
      },
    },
  ];
}

export interface PlayerRayHit {
  t: number;
  region: HitRegion;
  point: Vec3;
}

/** Raio contra um jogador. Retorna a regiao mais proxima atingida. */
export function rayPlayer(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  targetPos: Vec3,
): PlayerRayHit | null {
  // Rejeicao rapida: esfera envolvente antes de testar 3 caixas.
  const cx = targetPos.x - origin.x;
  const cy = targetPos.y + GAME.PLAYER.HEIGHT * 0.5 - origin.y;
  const cz = targetPos.z - origin.z;
  const proj = cx * dir.x + cy * dir.y + cz * dir.z;
  if (proj < -1.5 || proj > maxDist + 1.5) return null;
  const distSq = cx * cx + cy * cy + cz * cz - proj * proj;
  const r = GAME.PLAYER.HEIGHT * 0.6;
  if (distSq > r * r) return null;

  let best: PlayerRayHit | null = null;
  for (const part of playerHitboxes(targetPos)) {
    const t = rayAABB(origin, dir, part.box, maxDist);
    if (t === null) continue;
    if (!best || t < best.t) {
      best = {
        t,
        region: part.region,
        point: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t },
      };
    }
  }
  return best;
}
