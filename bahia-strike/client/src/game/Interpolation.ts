import { GAME, lerpAngle, lerpVec, type PlayerSnapshot, type WorldSnapshot } from '@bahia/shared';

/**
 * Buffer de snapshots + interpolacao do jogador remoto.
 *
 * Desenhar o adversario no snapshot mais recente daria solavanco a 20Hz. Em vez
 * disso desenhamos o passado recente (INTERP_DELAY_MS) e interpolamos entre dois
 * snapshots. O custo e ver o inimigo ~110ms atrasado - e exatamente por isso que
 * o servidor faz compensacao de lag com a mesma constante.
 */
export class Interpolation {
  private buffer: WorldSnapshot[] = [];
  /** Estimativa de (relogio do servidor - relogio local). */
  private clockOffset = 0;
  private hasOffset = false;

  push(snap: WorldSnapshot, localNow: number): void {
    const offset = snap.t - localNow;
    if (!this.hasOffset) {
      this.clockOffset = offset;
      this.hasOffset = true;
    } else {
      // Converge devagar para nao reagir a um unico pacote atrasado.
      this.clockOffset += (offset - this.clockOffset) * 0.08;
      // Se o pacote chegou "mais cedo" que a estimativa, o relogio estava atrasado.
      if (offset > this.clockOffset) this.clockOffset = offset;
    }

    this.buffer.push(snap);
    this.buffer.sort((a, b) => a.t - b.t);
    while (this.buffer.length > 40) this.buffer.shift();
  }

  get latest(): WorldSnapshot | null {
    return this.buffer.length > 0 ? this.buffer[this.buffer.length - 1] : null;
  }

  serverTime(localNow: number): number {
    return localNow + this.clockOffset;
  }

  /** Estado interpolado de um jogador no instante de renderizacao. */
  sample(playerId: string, localNow: number): PlayerSnapshot | null {
    if (this.buffer.length === 0) return null;
    const renderTime = this.serverTime(localNow) - GAME.NET.INTERP_DELAY_MS;

    let older: WorldSnapshot | null = null;
    let newer: WorldSnapshot | null = null;
    for (let i = this.buffer.length - 1; i >= 0; i--) {
      if (this.buffer[i].t <= renderTime) {
        older = this.buffer[i];
        newer = this.buffer[i + 1] ?? null;
        break;
      }
    }
    if (!older) {
      // Ainda nao ha passado suficiente: mostra o mais antigo que temos.
      const first = this.buffer[0];
      return first.players.find((p) => p.id === playerId) ?? null;
    }
    const a = older.players.find((p) => p.id === playerId);
    if (!a) return null;
    if (!newer) return a;
    const b = newer.players.find((p) => p.id === playerId);
    if (!b) return a;

    const span = newer.t - older.t;
    const f = span > 0 ? Math.min(1, Math.max(0, (renderTime - older.t) / span)) : 0;
    return {
      ...b,
      pos: lerpVec(a.pos, b.pos, f),
      yaw: lerpAngle(a.yaw, b.yaw, f),
      pitch: a.pitch + (b.pitch - a.pitch) * f,
    };
  }

  clear(): void {
    this.buffer.length = 0;
    this.hasOffset = false;
    this.clockOffset = 0;
  }
}
