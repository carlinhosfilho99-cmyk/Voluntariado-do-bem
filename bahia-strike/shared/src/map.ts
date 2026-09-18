import type { Vec3 } from './types.js';

/**
 * MAPA: CENTRO ANTIGO (Salvador ficticia)
 *
 * DECISAO DE LEVEL DESIGN: a geometria SOLIDA e gerada por simetria rotacional
 * de 180 graus em torno da origem ((x,z) -> (-x,-z)). Isso torna o equilibrio
 * entre os dois spawns demonstravel, e nao apenas "parece justo": qualquer
 * vantagem do spawn A existe identica para o spawn B.
 *
 * A decoracao (mar, palmeiras, placas, postes) NAO e simetrica e NAO colide,
 * para o mapa ter personalidade sem comprometer o equilibrio.
 *
 * Eixos: +Y para cima. Chao jogavel em y=0. Area util x in [-32,32], z in [-26,26].
 */

export type BoxKind =
  | 'ground'
  | 'wall'
  | 'building'
  | 'terrace'
  | 'stair'
  | 'crate'
  | 'stall'
  | 'planter'
  | 'coreto';

export interface MapBox {
  id: string;
  min: Vec3;
  max: Vec3;
  kind: BoxKind;
  /** false = puramente visual, sem colisao e sem bloquear tiro. */
  solid: boolean;
  color: number;
  accent?: number;
}

export type PropKind = 'palm' | 'post' | 'sign' | 'laundry' | 'bench' | 'bunting';

export interface MapProp {
  kind: PropKind;
  pos: Vec3;
  rot: number;
  scale: number;
  color?: number;
  text?: string;
}

export interface SpawnPoint {
  id: 'A' | 'B';
  pos: Vec3;
  yaw: number;
}

export interface MapData {
  name: string;
  boxes: MapBox[];
  props: MapProp[];
  spawns: SpawnPoint[];
  bounds: { min: Vec3; max: Vec3 };
}

const box = (
  id: string,
  min: [number, number, number],
  max: [number, number, number],
  kind: BoxKind,
  color: number,
  opts: { solid?: boolean; accent?: number } = {},
): MapBox => ({
  id,
  min: { x: min[0], y: min[1], z: min[2] },
  max: { x: max[0], y: max[1], z: max[2] },
  kind,
  solid: opts.solid !== false,
  color,
  accent: opts.accent,
});

/** Espelha um box pela rotacao de 180 graus em torno de Y. */
function mirrorBox(b: MapBox): MapBox {
  return {
    ...b,
    id: b.id.replace('.a', '.b'),
    min: { x: -b.max.x, y: b.min.y, z: -b.max.z },
    max: { x: -b.min.x, y: b.max.y, z: -b.min.z },
  };
}

// Paleta "Salvador estilizada": fachadas coloniais lavadas pelo sol.
const C = {
  ground: 0x9a8e7e,
  calcada: 0xb7ad9c,
  amarelo: 0xe8b44a,
  rosa: 0xd9736f,
  azul: 0x5b8fb0,
  verde: 0x6f9e70,
  branco: 0xe7e0d2,
  terracota: 0xc0684a,
  madeira: 0x8a5a3b,
  pedra: 0xa39a8b,
  telha: 0x9c4b32,
};

/**
 * Metade "a" do mapa. Cada box aqui gera automaticamente seu espelho.
 * Tudo que estiver nesta lista pertence ao lado do spawn A.
 */
function halfBoxes(): MapBox[] {
  return [
    // --- Perimetro: parede oeste (vira leste no espelho) ---
    box('perim.oeste.a', [-34, 0, -28], [-32, 9, 28], 'wall', C.pedra, { accent: C.branco }),
    // --- Perimetro: mureta norte, baixa, para ver o mar (vira sul no espelho) ---
    box('perim.norte.a', [-34, 0, -28], [34, 2.4, -26], 'wall', C.branco, { accent: C.azul }),

    // --- Quarteirao noroeste, cortado por um beco ---
    box('bloco.no1.a', [-24, 0, -24], [-11, 7, -18.5], 'building', C.amarelo, { accent: C.telha }),
    box('bloco.no2.a', [-24, 0, -16], [-11, 7, -11], 'building', C.rosa, { accent: C.telha }),

    // --- Quarteirao nordeste: parte alta + terraco acessivel por escadaria ---
    box('bloco.ne.a', [16, 0, -24], [24, 7, -11], 'building', C.azul, { accent: C.telha }),
    box('terraco.ne.a', [11, 0, -24], [16, 3.2, -15.5], 'terrace', C.branco, { accent: C.terracota }),

    // --- Cobertura de rua (barraca de feira) quebrando o corredor oeste ---
    box('barraca.a', [-30, 0, -6], [-27, 2.4, -2], 'stall', C.verde, { accent: C.amarelo }),
    box('caixote.oeste.a', [-26.6, 0, 3], [-24.6, 1.6, 5], 'crate', C.madeira),

    // --- Cobertura na praca e nas ruas ---
    box('caixote.praca.a', [-8, 0, -8], [-6.5, 1.2, -6.5], 'crate', C.madeira),
    box('caixote.rua.a', [-13.5, 0, -2], [-11.8, 1.0, -0.3], 'crate', C.madeira),
    box('jardineira.a', [-9, 0, 13], [-5, 0.9, 15], 'planter', C.verde, { accent: C.terracota }),
    box('caixote.norte.a', [2.5, 0, -16.5], [4.5, 1.3, -14.5], 'crate', C.madeira),
  ];
}

/** Geometria propria do centro - ja simetrica por construcao. */
function centerBoxes(): MapBox[] {
  const out: MapBox[] = [
    box('chao', [-34, -1, -28], [34, 0, 28], 'ground', C.ground),
    // Coreto da praca: plataforma + 4 pilares + telhado.
    box('coreto.base', [-3.2, 0, -3.2], [3.2, 1.1, 3.2], 'coreto', C.calcada, { accent: C.branco }),
    box('coreto.tel', [-4, 3.2, -4], [4, 3.6, 4], 'coreto', C.telha),
  ];
  const p = 0.35;
  const corners: Array<[number, number]> = [
    [-3.0, -3.0],
    [3.0, -3.0],
    [-3.0, 3.0],
    [3.0, 3.0],
  ];
  corners.forEach(([cx, cz], i) => {
    out.push(
      box(
        `coreto.pilar${i}`,
        [cx - p, 1.1, cz - p],
        [cx + p, 3.2, cz + p],
        'coreto',
        C.branco,
      ),
    );
  });
  return out;
}

/** Escadaria da ladeira: degraus reais, subidos pelo step-up da fisica. */
function stairBoxes(): MapBox[] {
  const steps: MapBox[] = [];
  const STEP_COUNT = 8;
  const RISE = 3.2 / STEP_COUNT; // 0.4 - abaixo do STEP_HEIGHT (0.55)
  const RUN = 6 / STEP_COUNT; // 0.75
  const zTop = -15.5;
  for (let i = 0; i < STEP_COUNT; i++) {
    const zFar = zTop + RUN * (STEP_COUNT - i); // degrau mais baixo fica mais longe
    steps.push(
      box(
        `escada.a${i}`,
        [11, 0, zFar - RUN],
        [16, RISE * (i + 1), zFar],
        'stair',
        C.pedra,
        { accent: C.branco },
      ),
    );
  }
  return steps;
}

function decorProps(): MapProp[] {
  const props: MapProp[] = [];
  // Palmeiras na praca e nas calcadas (visual, sem colisao - evita jogador preso).
  const palms: Array<[number, number]> = [
    [-7.5, 5.5], [7.5, -5.5], [-6.5, -12], [6.5, 12],
    [-19, -8], [19, 8], [-28, 12], [28, -12], [0, 19], [0, -19],
  ];
  palms.forEach(([x, z], i) => {
    props.push({ kind: 'palm', pos: { x, y: 0, z }, rot: i * 0.7, scale: 0.9 + (i % 3) * 0.15 });
  });
  // Postes de iluminacao (visual, sem colisao).
  const posts: Array<[number, number]> = [
    [-10.5, -10.5], [10.5, 10.5], [-10.5, 10.5], [10.5, -10.5],
    [-26, -14], [26, 14], [-26, 16], [26, -16], [0, -22], [0, 22],
  ];
  posts.forEach(([x, z]) => props.push({ kind: 'post', pos: { x, y: 0, z }, rot: 0, scale: 1 }));

  // Comercio ficticio - placas nas fachadas.
  props.push(
    { kind: 'sign', pos: { x: -11.1, y: 3.4, z: -21 }, rot: Math.PI / 2, scale: 1, text: 'MERCEARIA DONA NEUZA', color: 0xe8b44a },
    { kind: 'sign', pos: { x: 11.1, y: 3.4, z: 21 }, rot: -Math.PI / 2, scale: 1, text: 'BAR DO CACAU', color: 0x5b8fb0 },
    { kind: 'sign', pos: { x: -11.1, y: 3.2, z: -13.5 }, rot: Math.PI / 2, scale: 0.9, text: 'ACARAJE DA TIA', color: 0xd9736f },
    { kind: 'sign', pos: { x: 16.1, y: 4.2, z: -18 }, rot: Math.PI / 2, scale: 0.9, text: 'LADEIRA DO CRAVO', color: 0xe7e0d2 },
    { kind: 'sign', pos: { x: -16.1, y: 4.2, z: 18 }, rot: -Math.PI / 2, scale: 0.9, text: 'BECO DO SAMBA', color: 0x6f9e70 },
  );
  // Varais de roupa entre casaroes (o beco vivo).
  props.push(
    { kind: 'laundry', pos: { x: -17.5, y: 4.6, z: -17.25 }, rot: 0, scale: 1 },
    { kind: 'laundry', pos: { x: 17.5, y: 4.6, z: 17.25 }, rot: 0, scale: 1 },
  );
  // Bandeirinhas de festa junina sobre a praca.
  props.push(
    { kind: 'bunting', pos: { x: 0, y: 5.2, z: -8 }, rot: 0, scale: 1 },
    { kind: 'bunting', pos: { x: 0, y: 5.2, z: 8 }, rot: 0, scale: 1 },
  );
  props.push(
    { kind: 'bench', pos: { x: -6, y: 0, z: 6 }, rot: 0.4, scale: 1 },
    { kind: 'bench', pos: { x: 6, y: 0, z: -6 }, rot: 0.4 + Math.PI, scale: 1 },
  );
  return props;
}

function buildMap(): MapData {
  const half = halfBoxes();
  const stairs = stairBoxes();
  const solidHalf = [...half, ...stairs];
  const boxes: MapBox[] = [
    ...centerBoxes(),
    ...solidHalf,
    ...solidHalf.map(mirrorBox),
  ];
  // IDs unicos garantidos (o espelho troca ".a" por ".b").
  const seen = new Set<string>();
  for (const b of boxes) {
    let id = b.id;
    let n = 1;
    while (seen.has(id)) id = `${b.id}#${n++}`;
    b.id = id;
    seen.add(id);
  }

  const spawnPos: Array<{ id: 'A' | 'B'; pos: Vec3 }> = [
    { id: 'A', pos: { x: -28, y: 0, z: -20 } },
    { id: 'B', pos: { x: 28, y: 0, z: 20 } },
  ];
  const spawns: SpawnPoint[] = spawnPos.map(({ id, pos }) => ({
    id,
    pos,
    // Olhando para o centro da praca.
    yaw: Math.atan2(pos.x, pos.z),
  }));

  return {
    name: 'CENTRO ANTIGO',
    boxes,
    props: decorProps(),
    spawns,
    bounds: { min: { x: -34, y: -14, z: -28 }, max: { x: 34, y: 40, z: 28 } },
  };
}

export const CENTRO_ANTIGO: MapData = buildMap();

/** Apenas os boxes que participam de colisao e bloqueio de tiro. */
export const SOLID_BOXES: MapBox[] = CENTRO_ANTIGO.boxes.filter((b) => b.solid);
