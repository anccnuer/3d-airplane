import type {
  ClientMessage,
  GameEvent,
  InputCommand,
  RoomInfo,
  RoomSummary,
  ServerMessage,
  Snapshot,
  Standing
} from '@classroom-arena/shared';

export interface NetEvents {
  welcome: { playerId: string; token: string; serverTime: number; tickRate: number };
  room_list: { rooms: RoomSummary[] };
  room_state: { room: RoomInfo };
  match_start: { startsAt: number; endsAt: number };
  snapshot: Snapshot;
  game_events: { events: GameEvent[] };
  result: { standings: Standing[]; durationSeconds: number };
  error: { message: string };
  status: { connected: boolean };
}

type Listener<K extends keyof NetEvents> = (payload: NetEvents[K]) => void;

const TOKEN_KEY = 'classroom-sky-token';

export class NetClient {
  private socket: WebSocket | null = null;
  private listeners = new Map<keyof NetEvents, Set<Listener<never>>>();
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private url = '';
  private closed = false;
  private clockOffsetMs = 0;
  private hasClock = false;
  private reconnectDelayMs = 1200;
  private bestRttMs = Number.POSITIVE_INFINITY;
  private lastPingAt = 0;

  playerId = '';
  token = '';
  room: RoomInfo | null = null;
  connected = false;

  on<K extends keyof NetEvents>(event: K, listener: Listener<K>): () => void {
    const set = this.listeners.get(event) ?? new Set<Listener<never>>();
    set.add(listener as Listener<never>);
    this.listeners.set(event, set);
    return () => set.delete(listener as Listener<never>);
  }

  private emit<K extends keyof NetEvents>(event: K, payload: NetEvents[K]): void {
    this.listeners.get(event)?.forEach((listener) => (listener as Listener<K>)(payload));
  }

  connect(address: string): void {
    this.closed = false;
    this.url = normalizeWsUrl(address);
    this.open();
  }

  /** 切换服务器地址：关闭旧连接但保留事件监听与当前会话状态。 */
  reconnect(address: string): void {
    this.closed = false;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.reconnectTimer = null;
    this.pingTimer = null;
    const previous = this.socket;
    this.socket = null;
    if (previous) {
      previous.onclose = null;
      previous.onerror = null;
      previous.onmessage = null;
      previous.close();
    }
    this.connected = false;
    this.emit('status', { connected: false });
    this.url = normalizeWsUrl(address);
    this.open();
  }

  private open(): void {
    if (this.closed || !this.url) return;
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onopen = () => {
      this.connected = true;
      this.reconnectDelayMs = 1200;
      this.bestRttMs = Number.POSITIVE_INFINITY;
      this.emit('status', { connected: true });
      if (this.token) {
        this.send({ type: 'reconnect', token: this.token });
      } else {
        this.send({ type: 'hello', versions: [1], name: '' });
      }
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping', at: Date.now() });
      }, 5000);
    };
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        this.handle(message);
      } catch {
        // 忽略非法消息
      }
    };
    socket.onclose = () => {
      this.socket = null;
      this.connected = false;
      this.emit('status', { connected: false });
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = null;
      if (!this.closed) {
        // 指数退避重连（上限 15 秒），连接成功后重置
        const delay = this.reconnectDelayMs;
        this.reconnectDelayMs = Math.min(15000, Math.round(delay * 1.6));
        this.reconnectTimer = window.setTimeout(() => this.open(), delay);
      }
    };
    socket.onerror = () => socket.close();
  }

  private handle(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.playerId = message.playerId;
        this.token = message.token;
        try { localStorage.setItem(TOKEN_KEY, this.token); } catch { /* ignore */ }
        this.trackClock(message.serverTime);
        this.emit('welcome', message);
        this.send({ type: 'list_rooms' });
        if (this.room) this.rejoin(this.room.code);
        break;
      case 'room_list':
        this.emit('room_list', message);
        break;
      case 'room_state':
        this.room = message.room;
        this.emit('room_state', message);
        break;
      case 'match_start':
        this.emit('match_start', message);
        break;
      case 'snapshot':
        this.trackClock(message.serverTime);
        this.emit('snapshot', message);
        break;
      case 'game_events':
        this.emit('game_events', message);
        break;
      case 'result':
        this.emit('result', message);
        break;
      case 'pong': {
        // RTT 补偿：serverTime 是服务器回复时刻，以最小 RTT 样本估计偏移
        const now = Date.now();
        const rtt = Math.max(0, now - message.at);
        const offset = message.serverTime + rtt / 2 - now;
        if (rtt <= this.bestRttMs * 1.5 || !Number.isFinite(this.bestRttMs)) {
          this.bestRttMs = Math.min(this.bestRttMs, rtt);
          if (!this.hasClock) {
            this.clockOffsetMs = offset;
            this.hasClock = true;
          } else {
            this.clockOffsetMs += (offset - this.clockOffsetMs) * 0.25;
          }
        }
        this.lastPingAt = now;
        break;
      }
      case 'error':
        // 旧 token 失效（例如服务器重启）：清掉 token 并以新身份 hello，避免后续消息因无会话被忽略
        if (message.message === '重连失败' && this.token) {
          this.token = '';
          try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
          this.send({ type: 'hello', versions: [1], name: '' });
          break;
        }
        this.emit('error', message);
        break;
    }
  }

  private trackClock(serverTime: number): void {
    const observed = serverTime - Date.now();
    if (!this.hasClock) {
      this.clockOffsetMs = observed;
      this.hasClock = true;
      return;
    }
    this.clockOffsetMs += (observed - this.clockOffsetMs) * 0.1;
    void this.lastPingAt;
  }

  serverNow(): number {
    return Date.now() + this.clockOffsetMs;
  }

  hasServerClock(): boolean {
    return this.hasClock;
  }

  send(message: ClientMessage | { type: 'list_rooms' }): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  setName(name: string): void {
    this.send({ type: 'set_name', name });
  }

  createRoom(name: string, roomName: string): void {
    this.setName(name);
    this.send({ type: 'create_room', name, roomName });
  }

  joinRoom(name: string, code: string): void {
    this.setName(name);
    this.send({ type: 'join_room', name, code });
  }

  setPlane(planeId: string): void {
    this.send({ type: 'set_plane', planeId });
  }

  setReady(ready: boolean): void {
    this.send({ type: 'set_ready', ready });
  }

  rematch(): void {
    this.send({ type: 'rematch' });
  }

  leaveRoom(): void {
    this.room = null;
    this.send({ type: 'leave_room' });
  }

  /** 重连后用同一房间码重新加入。 */
  rejoin(code: string): void {
    this.send({ type: 'join_room', name: '', code });
    this.send({ type: 'list_rooms' });
  }

  sendInput(input: Omit<InputCommand, 'type'>): void {
    this.send({ type: 'input', ...input });
  }

  dispose(): void {
    this.closed = true;
    this.connected = false;
    this.emit('status', { connected: false });
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    const previous = this.socket;
    this.socket = null;
    if (previous) {
      previous.onclose = null;
      previous.onerror = null;
      previous.onmessage = null;
      previous.close();
    }
    this.listeners.clear();
  }
}

export function normalizeWsUrl(address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return `ws://${location.hostname}:60000/ws`;
  if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
    return trimmed.includes('/ws') ? trimmed : `${trimmed.replace(/\/$/, '')}/ws`;
  }
  return `ws://${trimmed.replace(/\/$/, '')}/ws`;
}
