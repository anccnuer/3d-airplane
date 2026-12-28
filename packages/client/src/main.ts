import './styles.css';
import { PLANES, type GameEvent, type RoomInfo, type Standing } from '@classroom-arena/shared';
import { AppEngine } from './render/Engine';
import { createWorldScene } from './render/SceneBuilder';
import { LobbyScene } from './render/LobbyScene';
import { BabylonGame, type HudState } from './render/BabylonGame';
import { NetClient, normalizeWsUrl } from './net/NetClient';
import { MenuUI, type Screen } from './ui/Menu';
import { Hud, type RadarDot } from './ui/Hud';

const canvas = document.getElementById('babylon-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const appEngine = new AppEngine(canvas);
const world = createWorldScene(appEngine.engine);
const net = new NetClient();

let screen: Screen = 'loading';
let lobby: LobbyScene | null = null;
let game: BabylonGame | null = null;
let hud: Hud | null = null;
let selectedPlane = PLANES[0].id;
let ready = false;
let killFeed: string[] = [];
let radarPlayers: RadarDot[] = [];
let countdown = '';
let countdownTimer: number | null = null;

const menu = new MenuUI(uiRoot, {
  connect: (address) => {
    net.reconnect(address);
  },
  createRoom: (name, roomName) => {
    net.createRoom(name, roomName);
  },
  joinRoom: (name, code) => {
    if (!code) {
      menu.update({ error: '请输入 5 位房间码' });
      return;
    }
    net.joinRoom(name, code);
  },
  setPlane: (planeId) => {
    selectedPlane = planeId;
    net.setPlane(planeId);
    lobby?.setPreview(planeId);
    menu.update({ selectedPlane, error: '' });
  },
  setReady: (value) => {
    ready = value;
    net.setReady(value);
    menu.update({ ready });
  },
  leaveRoom: () => {
    net.leaveRoom();
    enterMenu();
  },
  replay: () => {
    ready = false;
    net.setReady(false);
    enterHangar();
  }
});

function syncMenu(): void {
  menu.update({
    screen, room: net.room, selectedPlane, ready, countdown,
    standings: [], connected: net.connected
  });
}

function enterMenu(): void {
  stopGame();
  screen = 'menu';
  stopCountdown();
  if (!lobby) {
    lobby = new LobbyScene(world.scene, world.assets);
    lobby.setPreview(null);
    lobby.start(() => world.scene.render());
  }
  syncMenu();
}

function enterHangar(): void {
  stopGame();
  screen = 'hangar';
  if (!lobby) {
    lobby = new LobbyScene(world.scene, world.assets);
    lobby.start(() => world.scene.render());
  }
  lobby.setPreview(selectedPlane);
  syncMenu();
}

function enterPlaying(): void {
  stopCountdown();
  lobby?.dispose();
  lobby = null;
  screen = 'playing';
  killFeed = [];
  radarPlayers = [];
  game = new BabylonGame(canvas, world.scene, world.assets, {
    sendInput: (input) => net.sendInput(input),
    onHud: (state: HudState) => {
      hud?.update(state, radarPlayers, killFeed);
    },
    serverNow: () => net.serverNow()
  });
  game.setRoomInfo(net.room!);
  game.setLocalPlayer(net.playerId);
  game.start();
  hud = new Hud(world.scene);
  syncMenu();
}

function stopGame(): void {
  game?.dispose();
  game = null;
  hud?.dispose();
  hud = null;
}

function stopCountdown(): void {
  if (countdownTimer !== null) window.clearInterval(countdownTimer);
  countdownTimer = null;
  countdown = '';
}

function startCountdown(startsAt: number): void {
  stopCountdown();
  countdownTimer = window.setInterval(() => {
    const left = Math.max(0, (startsAt - net.serverNow()) / 1000);
    countdown = left > 0 ? `开局倒计时 ${left.toFixed(1)} 秒` : '起飞！';
    if (screen === 'hangar') menu.update({ countdown });
    if (left <= 0) stopCountdown();
  }, 100);
}

function handleRoomState(room: RoomInfo): void {
  const local = room.players.find((player) => player.id === net.playerId);
  if (local) {
    selectedPlane = local.planeId;
    ready = local.ready;
  }
  if (room.state === 'playing' && screen !== 'playing') {
    enterPlaying();
  } else if (room.state === 'countdown') {
    if (screen !== 'hangar' && screen !== 'playing') enterHangar();
    startCountdown(room.startsAt ?? net.serverNow() + 3000);
    syncMenu();
  } else if (room.state === 'lobby' && screen === 'result') {
    enterHangar();
  } else if (screen === 'menu' && room.code) {
    enterHangar();
  } else if (screen === 'hangar') {
    syncMenu();
  }
}

function handleEvents(events: GameEvent[]): void {
  game?.handleEvents(events);
  const lines = events.filter((event) => event.text).map((event) => event.text!);
  if (lines.length) killFeed = [...lines.reverse(), ...killFeed].slice(0, 5);
}

net.on('welcome', () => {
  syncMenu();
});
net.on('status', ({ connected }) => {
  menu.update({ connected, error: connected ? '' : '连接断开，正在重连…' });
});
net.on('room_list', ({ rooms }) => {
  menu.update({ rooms });
});
net.on('room_state', ({ room }) => {
  handleRoomState(room);
});
net.on('match_start', ({ startsAt }) => {
  startCountdown(startsAt);
});
net.on('snapshot', (snapshot) => {
  game?.applySnapshot(snapshot);
  radarPlayers = snapshot.players.map((player, index) => ({
    x: player.position[0],
    z: player.position[2],
    color: ['#22D3EE', '#F59E0B', '#A78BFA', '#34D399'][index % 4],
    alive: player.alive
  }));
});
net.on('game_events', ({ events }) => handleEvents(events));
net.on('result', ({ standings }: { standings: Standing[] }) => {
  stopGame();
  stopCountdown();
  screen = 'result';
  menu.update({ screen, standings, ready: false });
  lobby = new LobbyScene(world.scene, world.assets);
  lobby.setPreview(null);
  lobby.start(() => world.scene.render());
});
net.on('error', ({ message }) => {
  menu.update({ error: message });
});

async function boot(): Promise<void> {
  await world.assets.loadAll((loaded, total) => {
    menu.setLoadingProgress(`正在加载 Blender 模型… ${Math.round(loaded / total * 100)}%`);
  });
  world.assets.addWorld();
  enterMenu();
  appEngine.run(() => world.scene.render());
  const saved = (() => {
    try { return localStorage.getItem('classroom-sky-address') || ''; } catch { return ''; }
  })();
  net.connect(normalizeWsUrl(saved || `ws://${location.hostname}:60000/ws`));
}

if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__ARENA__ = {
    world, net, appEngine,
    get lobby() { return lobby; },
    get game() { return game; }
  };
}

void boot();
