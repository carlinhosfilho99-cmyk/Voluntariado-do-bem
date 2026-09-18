import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Button,
  CENTRO_ANTIGO,
  CollisionWorld,
  GAME,
  HitRegion,
  HITBOX,
  SOLID_BOXES,
  applyDamage,
  applyInput,
  computeDamage,
  dirFromAngles,
  getWeapon,
  raycastWorld,
  rayPlayer,
  type InputCommand,
  type MovementState,
} from '@bahia/shared';
import { sanitizeCode, sanitizeCommands, sanitizeName } from '../src/validation.js';

const world = new CollisionWorld(CENTRO_ANTIGO.boxes);

function state(x: number, y: number, z: number): MovementState {
  return { pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, onGround: true };
}
function input(over: Partial<InputCommand> = {}): InputCommand {
  return { seq: 1, dtMs: 1000 / 60, buttons: 0, yaw: 0, pitch: 0, weapon: 1, ...over };
}
function simulate(s: MovementState, cmdOver: Partial<InputCommand>, ms: number, frozen = false) {
  const step = 1000 / 60;
  for (let t = 0; t < ms; t += step) {
    applyInput(s, input({ ...cmdOver, dtMs: step }), world, frozen);
  }
  return s;
}

// --------------------------------------------------------------- MOVIMENTACAO

test('W anda para frente na direcao da camera (yaw=0 => -Z)', () => {
  const s = simulate(state(0, 0, -8), { buttons: Button.FORWARD, yaw: 0 }, 500);
  assert.ok(s.pos.z < -8.5, `esperado andar para -Z, ficou em ${s.pos.z}`);
  assert.ok(Math.abs(s.pos.x) < 0.05, 'nao deve derivar lateralmente');
});

test('S anda para tras, A e D andam lateralmente', () => {
  const back = simulate(state(0, 0, -8), { buttons: Button.BACK, yaw: 0 }, 400);
  assert.ok(back.pos.z > -7.5, 'S deve ir para +Z com yaw=0');

  const right = simulate(state(0, 0, -8), { buttons: Button.RIGHT, yaw: 0 }, 400);
  assert.ok(right.pos.x > 0.5, 'D deve ir para +X com yaw=0');

  const left = simulate(state(0, 0, -8), { buttons: Button.LEFT, yaw: 0 }, 400);
  assert.ok(left.pos.x < -0.5, 'A deve ir para -X com yaw=0');
});

test('movimento e relativo ao yaw (girar 90 graus troca o eixo)', () => {
  const s = simulate(state(0, 0, -8), { buttons: Button.FORWARD, yaw: Math.PI / 2 }, 500);
  assert.ok(s.pos.x < -0.5, `yaw=90 deve andar para -X, ficou em ${s.pos.x}`);
  assert.ok(Math.abs(s.pos.z + 8) < 0.1, 'nao deve mudar de Z');
});

test('diagonal nao e mais rapida que reto (normalizacao do wishdir)', () => {
  const reto = simulate(state(0, 0, -8), { buttons: Button.FORWARD, yaw: 0 }, 1000);
  const diag = simulate(state(0, 0, -8), { buttons: Button.FORWARD | Button.RIGHT, yaw: 0 }, 1000);
  const dReto = Math.hypot(reto.pos.x, reto.pos.z + 8);
  const dDiag = Math.hypot(diag.pos.x, diag.pos.z + 8);
  assert.ok(Math.abs(dReto - dDiag) < 0.15, `reto=${dReto} diag=${dDiag} deveriam ser iguais`);
});

test('velocidade converge para WALK_SPEED e SPRINT_SPEED', () => {
  const walk = simulate(state(0, 0, -8), { buttons: Button.FORWARD, yaw: 0 }, 1500);
  assert.ok(Math.abs(Math.hypot(walk.vel.x, walk.vel.z) - GAME.PLAYER.WALK_SPEED) < 0.2);

  const sprint = simulate(
    state(0, 0, -8),
    { buttons: Button.FORWARD | Button.SPRINT, yaw: 0 },
    1500,
  );
  assert.ok(Math.abs(Math.hypot(sprint.vel.x, sprint.vel.z) - GAME.PLAYER.SPRINT_SPEED) < 0.2);
});

test('sprint para tras nao existe (sprint so com W)', () => {
  const s = simulate(state(0, 0, -8), { buttons: Button.BACK | Button.SPRINT, yaw: 0 }, 1200);
  assert.ok(Math.hypot(s.vel.x, s.vel.z) <= GAME.PLAYER.WALK_SPEED + 0.2);
});

test('distancia percorrida independe do framerate (60fps vs 20fps)', () => {
  const fast = state(0, 0, -8);
  for (let t = 0; t < 1000; t += 1000 / 60) {
    applyInput(fast, input({ buttons: Button.FORWARD, dtMs: 1000 / 60 }), world);
  }
  const slow = state(0, 0, -8);
  for (let t = 0; t < 1000; t += 1000 / 20) {
    applyInput(slow, input({ buttons: Button.FORWARD, dtMs: 1000 / 20 }), world);
  }
  const diff = Math.abs(fast.pos.z - slow.pos.z);
  assert.ok(diff < 0.25, `diferenca de ${diff.toFixed(3)}m entre 60fps e 20fps`);
});

test('congelado (countdown/morto) o jogador nao se move', () => {
  const s = simulate(state(0, 0, -8), { buttons: Button.FORWARD | Button.JUMP, yaw: 0 }, 800, true);
  assert.ok(Math.abs(s.pos.z + 8) < 0.01, 'nao pode andar congelado');
  assert.ok(s.pos.y <= 0.001, 'nao pode pular congelado');
});

// -------------------------------------------------------------------- COLISAO

test('o jogador nao atravessa a parede do perimetro', () => {
  const s = simulate(state(-30, 0, 0), { buttons: Button.FORWARD, yaw: Math.PI / 2 }, 3000);
  assert.ok(s.pos.x > -32, `vazou para ${s.pos.x}, a parede esta em x=-32`);
});

test('o jogador nao sai do mapa por nenhuma das 4 bordas', () => {
  const dirs = [
    { yaw: 0, axis: 'z' as const, limit: -26, cmp: 'gt' as const },
    { yaw: Math.PI, axis: 'z' as const, limit: 26, cmp: 'lt' as const },
    { yaw: Math.PI / 2, axis: 'x' as const, limit: -32, cmp: 'gt' as const },
    { yaw: -Math.PI / 2, axis: 'x' as const, limit: 32, cmp: 'lt' as const },
  ];
  for (const d of dirs) {
    const s = simulate(state(0, 0, 0), { buttons: Button.FORWARD | Button.SPRINT, yaw: d.yaw }, 8000);
    const v = s.pos[d.axis];
    if (d.cmp === 'gt') assert.ok(v > d.limit, `vazou ${d.axis}=${v} (limite ${d.limit})`);
    else assert.ok(v < d.limit, `vazou ${d.axis}=${v} (limite ${d.limit})`);
    assert.ok(s.pos.y > GAME.PLAYER.KILL_Y, 'nao pode cair do mundo');
  }
});

test('o jogador nao atravessa o chao', () => {
  const s = state(0, 5, -8);
  simulate(s, {}, 2000);
  assert.ok(Math.abs(s.pos.y) < 0.02, `parou em y=${s.pos.y}, deveria pousar em 0`);
  assert.ok(s.onGround, 'deveria estar apoiado');
});

test('pulo sobe e volta; nao existe pulo duplo', () => {
  const s = state(0, 0, -8);
  applyInput(s, input({ buttons: Button.JUMP }), world);
  assert.ok(s.vel.y > 0, 'o pulo deve dar velocidade vertical');
  let maxY = 0;
  for (let t = 0; t < 1500; t += 1000 / 60) {
    // Segurar espaco o tempo todo nao pode gerar voo.
    applyInput(s, input({ buttons: Button.JUMP }), world);
    maxY = Math.max(maxY, s.pos.y);
  }
  assert.ok(maxY < 1.4, `subiu ${maxY}m segurando espaco - suspeita de pulo infinito`);
  assert.ok(s.pos.y < 1.3, 'deve ter voltado ao chao');
});

test('a escadaria da ladeira leva ao terraco (step-up funciona)', () => {
  // Comeca embaixo da escada, sobe rumo ao terraco (-Z).
  const s = state(13.5, 0, -8);
  simulate(s, { buttons: Button.FORWARD, yaw: 0 }, 3000);
  assert.ok(s.pos.y > 3.0, `deveria ter subido ao terraco (y=${s.pos.y.toFixed(2)})`);
  assert.ok(s.pos.z < -16, `deveria ter avancado para o terraco (z=${s.pos.z.toFixed(2)})`);
});

test('nao da para escalar predio de 7m pulando contra a parede', () => {
  const s = state(-12, 0, -20);
  simulate(s, { buttons: Button.FORWARD | Button.JUMP, yaw: -Math.PI / 2 }, 5000);
  assert.ok(s.pos.y < 0.8, `subiu para y=${s.pos.y} encostado na parede`);
});

test('nao da para subir no telhado do coreto a partir da plataforma', () => {
  const s = state(0, 1.1, 0);
  let maxY = 0;
  for (let t = 0; t < 3000; t += 1000 / 60) {
    applyInput(s, input({ buttons: Button.JUMP | Button.FORWARD }), world);
    maxY = Math.max(maxY, s.pos.y);
  }
  assert.ok(maxY < 3.2, `alcancou y=${maxY}, o telhado do coreto esta em 3.2`);
});

// --------------------------------------------------------------- MAPA/DESIGN

test('a geometria solida e simetrica por rotacao de 180 graus', () => {
  const key = (b: { min: any; max: any }) =>
    [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((n) => n.toFixed(3)).join('|');
  const set = new Set(SOLID_BOXES.map(key));
  const missing: string[] = [];
  for (const b of SOLID_BOXES) {
    const mirrored = {
      min: { x: -b.max.x, y: b.min.y, z: -b.max.z },
      max: { x: -b.min.x, y: b.max.y, z: -b.min.z },
    };
    if (!set.has(key(mirrored))) missing.push(b.id);
  }
  assert.deepEqual(missing, [], `boxes sem espelho: ${missing.join(', ')}`);
});

test('os dois spawns ficam a mesma distancia do centro e estao livres', () => {
  const [a, b] = CENTRO_ANTIGO.spawns;
  const da = Math.hypot(a.pos.x, a.pos.z);
  const db = Math.hypot(b.pos.x, b.pos.z);
  assert.ok(Math.abs(da - db) < 1e-6, `distancias diferentes: ${da} vs ${db}`);
  for (const s of CENTRO_ANTIGO.spawns) {
    const aabb = {
      min: { x: s.pos.x - GAME.PLAYER.RADIUS, y: s.pos.y, z: s.pos.z - GAME.PLAYER.RADIUS },
      max: {
        x: s.pos.x + GAME.PLAYER.RADIUS,
        y: s.pos.y + GAME.PLAYER.HEIGHT,
        z: s.pos.z + GAME.PLAYER.RADIUS,
      },
    };
    assert.ok(!world.anyOverlap(aabb), `spawn ${s.id} nasce dentro de geometria`);
  }
});

test('nenhum spawn ve o outro em linha reta (sem duelo instantaneo)', () => {
  const [a, b] = CENTRO_ANTIGO.spawns;
  const from = { x: a.pos.x, y: a.pos.y + GAME.PLAYER.EYE_HEIGHT, z: a.pos.z };
  const to = { x: b.pos.x, y: b.pos.y + GAME.PLAYER.EYE_HEIGHT, z: b.pos.z };
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const len = Math.hypot(d.x, d.y, d.z);
  const dir = { x: d.x / len, y: d.y / len, z: d.z / len };
  const hit = raycastWorld(world, from, dir, len);
  assert.ok(hit && hit.t < len, 'os spawns se enxergam - vantagem de primeiro tiro');
});

// ----------------------------------------------------------------- TIRO/DANO

test('a parede bloqueia o tiro (sem wallbang)', () => {
  const origin = { x: -12, y: 1.62, z: -20 };
  const dir = dirFromAngles(-Math.PI / 2, 0); // olhando para +X, contra o bloco
  const hit = raycastWorld(world, origin, dir, 60);
  assert.ok(hit, 'deveria acertar a parede do casarao');
  const alvo = { x: -5, y: 0, z: -20 }; // do outro lado do predio
  const pHit = rayPlayer(origin, dir, hit ? hit.t : 60, alvo);
  assert.equal(pHit, null, 'o tiro atravessou a parede e acertou o jogador');
});

test('hitbox: cabeca, tronco e pernas em alturas distintas', () => {
  const alvo = { x: 0, y: 0, z: 0 };
  const cast = (y: number) => rayPlayer({ x: 0, y, z: -5 }, { x: 0, y: 0, z: 1 }, 20, alvo);
  assert.equal(cast(1.7)?.region, HitRegion.HEAD);
  assert.equal(cast(1.2)?.region, HitRegion.TORSO);
  assert.equal(cast(0.4)?.region, HitRegion.LEGS);
  assert.equal(cast(2.4), null, 'acima da cabeca nao pode acertar');
  assert.equal(cast(-0.5), null, 'abaixo dos pes nao pode acertar');
});

test('a cabeca e mais estreita que o tronco (mirar na cabeca tem custo)', () => {
  assert.ok(HITBOX.HEAD_HALF_WIDTH < HITBOX.HALF_WIDTH);
  const alvo = { x: 0, y: 0, z: 0 };
  const tiro = rayPlayer({ x: 0.35, y: 1.7, z: -5 }, { x: 0, y: 0, z: 1 }, 20, alvo);
  assert.equal(tiro, null, 'a 0.35m do eixo nao deveria acertar a cabeca');
});

test('colete absorve metade do dano ate zerar', () => {
  const r1 = applyDamage({ hp: 100, armor: 50 }, 20);
  assert.equal(r1.hp, 90);
  assert.equal(r1.armor, 40);
  const r2 = applyDamage({ hp: 100, armor: 5 }, 100);
  assert.equal(r2.armor, 0);
  assert.equal(r2.hp, 5, 'o excedente do colete tem que machucar');
  const r3 = applyDamage({ hp: 100, armor: 0 }, 30);
  assert.equal(r3.hp, 70);
});

test('letalidade do rifle: 5 no tronco, 2 na cabeca', () => {
  const rifle = getWeapon(1);
  const shots = (region: HitRegion) => {
    let hp = GAME.MAX_HP;
    let armor = GAME.MAX_ARMOR;
    let n = 0;
    while (hp > 0 && n < 20) {
      const out = applyDamage({ hp, armor }, computeDamage(rifle, region, 15));
      hp = out.hp;
      armor = out.armor;
      n++;
    }
    return n;
  };
  assert.equal(shots(HitRegion.TORSO), 5);
  assert.equal(shots(HitRegion.HEAD), 2);
});

test('dano cai com a distancia, mas nunca vira zero', () => {
  const rifle = getWeapon(1);
  const perto = computeDamage(rifle, HitRegion.TORSO, 5);
  const longe = computeDamage(rifle, HitRegion.TORSO, 100);
  assert.ok(longe < perto, 'deveria haver falloff');
  assert.ok(longe >= 1, 'dano nunca pode ser 0');
});

// ------------------------------------------------------------------ SEGURANCA

test('sanitizacao rejeita input hostil', () => {
  const dirty = [
    { seq: 1, dtMs: 5000, buttons: 255, yaw: 0, pitch: 99, weapon: 99 },
    { seq: 2, dtMs: Number.NaN, buttons: 1, yaw: 0, pitch: 0, weapon: 0 },
    { seq: -5, dtMs: 16, buttons: 1, yaw: 0, pitch: 0, weapon: 0 },
    'nao sou um comando',
    null,
    { seq: 3, dtMs: 16, buttons: 1e9, yaw: Number.POSITIVE_INFINITY, pitch: 0, weapon: 0 },
  ];
  const clean = sanitizeCommands(dirty);
  assert.equal(clean.length, 2, 'so 2 comandos deveriam sobreviver');
  assert.ok(clean[0].dtMs <= GAME.NET.MAX_COMMAND_DT_MS, 'dt nao foi clampado');
  assert.ok(Math.abs(clean[0].pitch) <= GAME.CAMERA.PITCH_LIMIT, 'pitch nao foi travado');
  assert.ok(clean[0].weapon < 3, 'slot de arma invalido passou');
});

test('pacote gigante de comandos e truncado', () => {
  const huge = Array.from({ length: 5000 }, (_, i) => ({
    seq: i + 1,
    dtMs: 16,
    buttons: 1,
    yaw: 0,
    pitch: 0,
    weapon: 0,
  }));
  assert.equal(sanitizeCommands(huge).length, GAME.NET.MAX_COMMANDS_PER_PACKET);
  assert.deepEqual(sanitizeCommands('nao e array'), []);
  assert.deepEqual(sanitizeCommands(null), []);
});

test('codigo de sala so aceita o formato BAHxxx', () => {
  assert.equal(sanitizeCode('bah7kp'), 'BAH7KP');
  assert.equal(sanitizeCode('BAH123'), 'BAH123');
  assert.equal(sanitizeCode('XYZ123'), null, 'prefixo errado');
  assert.equal(sanitizeCode('BAH1'), null, 'tamanho errado');
  assert.equal(sanitizeCode('BAH-1!'), null, 'simbolos nao sao aceitos');
  assert.equal(sanitizeCode(42), null);
  // Formato valido mas sala inexistente -> o erro certo e NOT_FOUND, nao INVALID_CODE.
  assert.equal(sanitizeCode('BAH1O0'), 'BAH1O0');
});

test('nome de jogador e limpo e limitado', () => {
  assert.equal(sanitizeName('  Carlos  '), 'Carlos');
  assert.equal(sanitizeName('x'.repeat(100))?.length, GAME.ROOM.MAX_NAME_LENGTH);
  assert.equal(sanitizeName('   '), null);
  assert.equal(sanitizeName(123), null);
});
