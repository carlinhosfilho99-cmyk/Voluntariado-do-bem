import type { WeaponDef } from './types.js';

/**
 * Armas proprias do BAHIA STRIKE. Nomes, numeros e comportamento sao originais.
 * Sistema data-driven: adicionar uma arma nova = adicionar um objeto aqui.
 *
 * Balanceamento de referencia (100 HP + 50 colete = 150 de dano bruto para matar):
 *   MARE (pistola): 6 tiros no tronco / 3 na cabeca
 *   LADEIRA (rifle): 5 tiros no tronco / 2 na cabeca
 *   PELO (escopeta): 2 disparos de perto, quase inofensiva de longe
 */
export const WEAPONS: WeaponDef[] = [
  {
    id: 'mare',
    name: 'MARE .9',
    slot: 0,
    damage: 28,
    fireIntervalMs: 160,
    magazine: 12,
    reserveAmmo: 36,
    reloadMs: 1400,
    pellets: 1,
    spread: 0.003,
    spreadPerShot: 0.006,
    maxSpread: 0.05,
    recoil: 0.014,
    range: 90,
    falloffStart: 25,
    falloffEnd: 60,
    damageMinFactor: 0.65,
    automatic: false,
  },
  {
    id: 'ladeira',
    name: 'LADEIRA',
    slot: 1,
    damage: 35,
    fireIntervalMs: 110,
    magazine: 30,
    reserveAmmo: 60,
    reloadMs: 2300,
    pellets: 1,
    spread: 0.004,
    spreadPerShot: 0.0095,
    maxSpread: 0.078,
    recoil: 0.012,
    range: 120,
    falloffStart: 35,
    falloffEnd: 85,
    damageMinFactor: 0.75,
    automatic: true,
  },
  {
    id: 'pelo',
    name: 'PELO 12',
    slot: 2,
    damage: 14,
    fireIntervalMs: 850,
    magazine: 6,
    reserveAmmo: 18,
    reloadMs: 2600,
    pellets: 8,
    spread: 0.055,
    spreadPerShot: 0.004,
    maxSpread: 0.075,
    recoil: 0.05,
    range: 45,
    falloffStart: 6,
    falloffEnd: 20,
    damageMinFactor: 0.25,
    automatic: false,
  },
];

export const WEAPON_BY_SLOT: readonly WeaponDef[] = [...WEAPONS].sort((a, b) => a.slot - b.slot);

export function getWeapon(slot: number): WeaponDef {
  return WEAPON_BY_SLOT[slot] ?? WEAPON_BY_SLOT[0];
}

/** Slot com o qual o jogador nasce a cada round. */
export const DEFAULT_SLOT = 1;
