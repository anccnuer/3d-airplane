import { PLANES, type RoomInfo, type RoomSummary, type Standing } from '@classroom-arena/shared';

export interface MenuCallbacks {
  connect: (address: string) => void;
  createRoom: (name: string, roomName: string) => void;
  joinRoom: (name: string, code: string) => void;
  setPlane: (planeId: string) => void;
  setReady: (ready: boolean) => void;
  leaveRoom: () => void;
  replay: () => void;
  resume: () => void;
}

export type Screen = 'loading' | 'menu' | 'hangar' | 'playing' | 'result';

export class MenuUI {
  private readonly root: HTMLElement;
  private screen: Screen = 'loading';
  private name = '';
  private address = '';
  private roomName = '燕京小学空战';
  private joinCode = '';
  private selectedPlane = PLANES[0].id;
  private ready = false;
  private room: RoomInfo | null = null;
  private rooms: RoomSummary[] = [];
  private standings: Standing[] = [];
  private connected = false;
  private error = '';
  private countdown = '';
  private paused = false;

  constructor(root: HTMLElement, private readonly callbacks: MenuCallbacks) {
    this.root = root;
    try {
      this.name = localStorage.getItem('classroom-sky-name') || '';
      this.address = localStorage.getItem('classroom-sky-address') || '';
    } catch {
      // ignore
    }
    this.render();
  }

  setLoadingProgress(text: string): void {
    if (this.screen !== 'loading') return;
    this.root.innerHTML = `<div class="card loading"><h1>大家一起打飞机</h1><p>${escape(text)}</p><div class="progress"><span></span></div></div>`;
  }

  update(state: Partial<{
    screen: Screen; room: RoomInfo | null; rooms: RoomSummary[];
    standings: Standing[]; connected: boolean; error: string;
    selectedPlane: string; ready: boolean; countdown: string; paused: boolean;
  }>): void {
    Object.assign(this, state);
    if (state.selectedPlane !== undefined) this.selectedPlane = state.selectedPlane;
    if (state.room !== undefined) this.room = state.room;
    if (state.rooms !== undefined) this.rooms = state.rooms;
    if (state.standings !== undefined) this.standings = state.standings;
    if (state.connected !== undefined) this.connected = state.connected;
    if (state.error !== undefined) this.error = state.error;
    if (state.ready !== undefined) this.ready = state.ready;
    if (state.countdown !== undefined) this.countdown = state.countdown;
    if (state.paused !== undefined) this.paused = state.paused;
    if (state.screen !== undefined) this.screen = state.screen;
    this.render();
  }

  private render(): void {
    // 自动重连会频繁刷新状态，重绘前保留用户正在输入的内容
    if (this.screen === 'menu') {
      const name = (this.root.querySelector('#nickname') as HTMLInputElement | null)?.value;
      const address = (this.root.querySelector('#server') as HTMLInputElement | null)?.value;
      const roomName = (this.root.querySelector('#room-name') as HTMLInputElement | null)?.value;
      const joinCode = (this.root.querySelector('#join-code') as HTMLInputElement | null)?.value;
      if (name !== undefined) this.name = name;
      if (address !== undefined) this.address = address;
      if (roomName !== undefined) this.roomName = roomName;
      if (joinCode !== undefined) this.joinCode = joinCode;
    }
    if (this.screen === 'playing') {
      if (!this.paused) {
        this.root.innerHTML = '';
        return;
      }
      if (!this.root.querySelector('.overlay.pause')) {
        this.root.innerHTML = this.renderPause();
      }
      this.bind();
      return;
    }
    if (this.screen === 'loading') {
      this.setLoadingProgress('正在加载 Blender 模型…');
      return;
    }
    if (this.screen === 'menu') this.root.innerHTML = this.renderMenu();
    else if (this.screen === 'hangar') this.root.innerHTML = this.renderHangar();
    else if (this.screen === 'result') this.root.innerHTML = this.renderResult();
    this.bind();
  }

  private renderMenu(): string {
    const roomRows = this.rooms.length
      ? this.rooms.map((room) => `
        <button class="room-row" data-join="${escape(room.code)}" ${room.playerCount >= 4 ? 'disabled' : ''}>
          <span class="code">${escape(room.code)}</span>
          <span class="room-title">${escape(room.name)}</span>
          <span class="room-state">${escape(room.state)} · ${room.playerCount}/4</span>
        </button>`).join('')
      : '<p class="muted">暂无房间，创建一个开始飞行。</p>';
    return `
      <div class="overlay">
        <div class="card wide">
          <div class="title-row">
            <div><h1>大家一起打飞机</h1><p class="subtitle">燕京小学 · Babylon.js + Blender GLB</p></div>
            <span class="badge ${this.connected ? 'ok' : 'off'}">${this.connected ? '已连接' : '未连接'}</span>
          </div>
          ${this.error ? `<p class="error">${escape(this.error)}</p>` : ''}
          <div class="grid-2">
            <div class="field">
              <label for="nickname">昵称</label>
              <input id="nickname" maxlength="16" value="${escape(this.name)}" placeholder="飞行员" />
            </div>
            <div class="field">
              <label for="server">WebSocket 服务器</label>
              <input id="server" value="${escape(this.address)}" placeholder="ws://127.0.0.1:60000/ws" />
            </div>
          </div>
          <div class="actions">
            <button class="btn primary" id="btn-connect">连接服务器</button>
          </div>
          <div class="grid-2">
            <div class="panel">
              <h2>创建房间</h2>
              <div class="field"><label for="room-name">房间名</label>
                <input id="room-name" maxlength="24" value="${escape(this.roomName)}" /></div>
              <button class="btn" id="btn-create">创建并进入机库</button>
            </div>
            <div class="panel">
              <h2>加入房间</h2>
              <div class="field"><label for="join-code">5 位房间码</label>
                <input id="join-code" maxlength="5" value="${escape(this.joinCode)}" placeholder="ABCDE" /></div>
              <button class="btn" id="btn-join">输入房间码加入</button>
            </div>
          </div>
          <div class="panel">
            <h2>房间列表</h2>
            <div class="room-list">${roomRows}</div>
          </div>
          <p class="help">操作：W/S 油门 · 鼠标转向/俯仰（点击画面锁定指针）· Q/E 滚转 · 左键开火</p>
        </div>
      </div>`;
  }

  private renderHangar(): string {
    const cards = PLANES.map((plane) => `
      <button class="plane-card ${plane.id === this.selectedPlane ? 'selected' : ''}" data-plane="${plane.id}">
        <span class="plane-dot" style="background:${plane.color}"></span>
        <span class="plane-name">${escape(plane.name)}</span>
        <span class="plane-role">${escape(plane.role)}</span>
        <span class="plane-desc">${escape(plane.description)}</span>
      </button>`).join('');
    const players = (this.room?.players ?? []).map((player) => `
      <div class="player-row">
        <span>${escape(player.name)}</span>
        <span>${escape(player.planeId)}</span>
        <span>${player.ready ? '已准备' : '未准备'}</span>
        <span>${player.connected ? '在线' : '离线'}</span>
      </div>`).join('');
    return `
      <div class="overlay hangar">
        <div class="card hangar-left">
          <div class="title-row"><h1>机库</h1><span class="code-badge">${escape(this.room?.code ?? '')}</span></div>
          ${this.countdown ? `<p class="countdown">${escape(this.countdown)}</p>` : ''}
          ${this.error ? `<p class="error">${escape(this.error)}</p>` : ''}
          <div class="plane-list">${cards}</div>
          <div class="actions">
            <button class="btn primary" id="btn-ready">${this.ready ? '取消准备' : '准备起飞'}</button>
            <button class="btn" id="btn-leave">离开房间</button>
          </div>
        </div>
        <div class="card hangar-right">
          <h2>房间成员</h2>
          <div class="players">${players || '<p class="muted">等待玩家加入…</p>'}</div>
          <p class="help">至少 2 名玩家全部准备后开始 3 秒倒计时。</p>
        </div>
      </div>`;
  }

  private renderPause(): string {
    return `
      <div class="overlay pause">
        <div class="card">
          <h1>已暂停</h1>
          <p class="muted">点击「继续飞行」重新锁定鼠标</p>
          <div class="actions"><button class="btn primary" id="btn-resume">继续飞行</button></div>
          <p class="help">Esc 暂停 · Shift 精细操控 · 鼠标方向控制机头</p>
        </div>
      </div>`;
  }

  private renderResult(): string {
    const mvp = this.standings[0];
    const rows = this.standings.map((row, index) => `
      <tr class="${index === 0 ? 'mvp' : ''}"><td>${index === 0 ? '★' : index + 1}</td><td>${escape(row.name)}</td><td>${escape(row.planeId)}</td>
      <td>${row.score}</td><td>${row.kills}</td><td>${row.bestStreak ?? 0}</td><td>${row.deaths}</td><td>${row.damage}</td></tr>`).join('');
    const bestStreak = Math.max(0, ...this.standings.map((row) => row.bestStreak ?? 0));
    const highlight = mvp
      ? `<p class="mvp-banner">本场王牌：${escape(mvp.name)} · ${mvp.score} 分 · 击坠 ${mvp.kills} · 最高连杀 ${bestStreak}</p>`
      : '';
    return `
      <div class="overlay">
        <div class="card wide">
          <h1>对战结算</h1>
          ${highlight}
          <table class="standings">
            <thead><tr><th>#</th><th>玩家</th><th>机型</th><th>得分</th><th>击坠</th><th>最高连杀</th><th>被击坠</th><th>伤害</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="actions"><button class="btn primary" id="btn-replay">再来一局</button></div>
        </div>
      </div>`;
  }

  private bind(): void {
    const value = (id: string): string => (this.root.querySelector('#' + id) as HTMLInputElement | null)?.value.trim() ?? '';
    const saveIdentity = () => {
      this.name = value('nickname');
      this.address = value('server');
      try {
        localStorage.setItem('classroom-sky-name', this.name);
        localStorage.setItem('classroom-sky-address', this.address);
      } catch {
        // ignore
      }
    };
    this.root.querySelector('#btn-connect')?.addEventListener('click', () => {
      saveIdentity();
      this.callbacks.connect(this.address);
    });
    this.root.querySelector('#btn-create')?.addEventListener('click', () => {
      saveIdentity();
      this.roomName = value('room-name') || this.roomName;
      this.callbacks.createRoom(this.name || '飞行员', this.roomName);
    });
    this.root.querySelector('#btn-join')?.addEventListener('click', () => {
      saveIdentity();
      this.joinCode = value('join-code').toUpperCase();
      this.callbacks.joinRoom(this.name || '飞行员', this.joinCode);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-join]').forEach((button) => {
      button.addEventListener('click', () => {
        saveIdentity();
        this.callbacks.joinRoom(this.name || '飞行员', button.dataset.join || '');
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-plane]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.setPlane(button.dataset.plane || PLANES[0].id));
    });
    this.root.querySelector('#btn-ready')?.addEventListener('click', () => this.callbacks.setReady(!this.ready));
    this.root.querySelector('#btn-leave')?.addEventListener('click', () => this.callbacks.leaveRoom());
    this.root.querySelector('#btn-replay')?.addEventListener('click', () => this.callbacks.replay());
    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.callbacks.resume());
  }
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char] || char));
}
