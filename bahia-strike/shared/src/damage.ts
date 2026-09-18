import { GAME } from './constants.js';
import { HitRegion, type WeaponDef } from './types.js';
import { clamp } from './math.js';

export function regionMultiplier(region: HitRegion): number {
  switch (region) {
    case HitRegion.HEAD:
      return GAME.HIT.HEAD;
    case HitRegion.LEGS:
      return GAME.HIT.LEGS;
    default:
      return GAME.HIT.TORSO;
  }
}

/** Decaimento linear de dano por distancia, entre falloffStart e falloffEnd. */
export function falloffFactor(weapon: WeaponDef, distance: number): number {
  if (distance <= weapon.falloffStart) return 1;
  if (distance >= weapon.falloffEnd) return weapon.damageMinFactor;
  const t = (distance - weapon.falloffStart) / (weapon.falloffEnd - weapon.falloffStart);
  return 1 + (weapon.damageMinFactor - 1) * t;
}

export function computeDamage(weapon: WeaponDef, region: HitRegion, distance: number): number {
  const raw = weapon.damage * regionMultiplier(region) * falloffFactor(weapon, distance);
  // Arredonda para inteiro: HUD com "87.34 HP" nao ajuda ninguem.
  return Math.max(1, Math.round(raw));
}

export interface HealthState {
  hp: number;
  armor: number;
}

export interface DamageOutcome {
  hp: number;
  armor: number;
  /** Dano efetivamente retirado do HP. */
  hpLost: number;
  killed: boolean;
}

/**
 * Aplica dano considerando colete. Enquanto houver colete, metade do dano vai
 * para ele; se o colete acabar no meio do golpe, o restante sobra para o HP.
 */
export function applyDamage(state: HealthState, amount: number): DamageOutcome {
  let hp = state.hp;
  let armor = state.armor;
  let remaining = Math.max(0, amount);

  if (armor > 0) {
    const toArmor = remaining * GAME.ARMOR_ABSORB;
    const absorbed = Math.min(armor, toArmor);
    armor = clamp(armor - absorbed, 0, GAME.MAX_ARMOR);
    // O que o colete nao aguentou tambem machuca.
    remaining = remaining - absorbed;
  }

  hp = Math.max(0, hp - remaining);
  return {
    hp,
    armor: Math.round(armor),
    hpLost: state.hp - hp,
    killed: hp <= 0,
  };
}
