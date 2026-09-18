import { io, type Socket } from 'socket.io-client';
import { Events, type InputCommand } from '@bahia/shared';

type Handler = (payload: any) => void;

/**
 * Camada de rede do cliente. Responsabilidades: conectar, reconectar, medir
 * ping e empurrar inputs. Nao conhece regra de jogo - se souber, vira uma
 * segunda fonte de verdade competindo com o servidor.
 */
export class NetClient {
  private socket: Socket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  /** RTT medido pelo servidor (o valor que aparece no HUD). */
  ping = 0;
  connected = false;

  get url(): string {
    const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;
    if (fromEnv && fromEnv.length > 0) return fromEnv;
    // Sem variavel de ambiente: assume que o backend serve o proprio front.
    return window.location.origin;
  }

  connect(): Promise<void> {
    if (this.socket?.connected) return Promise.resolve();
    this.socket?.close();

    const socket = io(this.url, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 6,
      reconnectionDelay: 700,
      timeout: 8000,
    });
    this.socket = socket;

    socket.on(Events.PONG, (payload: { id: number; rtt: number }) => {
      this.ping = payload?.rtt ?? 0;
      socket.emit(Events.PING, { id: payload?.id });
    });

    for (const event of Object.values(Events)) {
      if (event === Events.PONG) continue;
      socket.on(event, (payload: unknown) => this.dispatch(event, payload));
    }
    socket.on('connect', () => {
      this.connected = true;
      this.dispatch('net:connected', null);
    });
    socket.on('disconnect', (reason: string) => {
      this.connected = false;
      this.dispatch('net:disconnected', reason);
    });
    socket.on('connect_error', (err: Error) => this.dispatch('net:error', err));

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Servidor nao respondeu.')), 10000);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('connect_error', (err: Error) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  on(event: string, handler: Handler): () => void {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(handler);
    return () => set?.delete(handler);
  }

  private dispatch(event: string, payload: unknown): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[NETWORK] handler de ${event} falhou`, err);
      }
    }
  }

  createRoom(name: string): void {
    this.socket?.emit(Events.ROOM_CREATE, { name });
  }

  joinRoom(code: string, name: string, token: string | null): void {
    this.socket?.emit(Events.ROOM_JOIN, { code, name, token });
  }

  sendInput(commands: InputCommand[]): void {
    if (commands.length === 0) return;
    this.socket?.emit(Events.INPUT, { c: commands });
  }

  rematch(): void {
    this.socket?.emit(Events.REMATCH);
  }

  leave(): void {
    this.socket?.emit(Events.ROOM_LEAVE);
  }

  disconnect(): void {
    this.socket?.close();
    this.socket = null;
    this.connected = false;
  }
}
