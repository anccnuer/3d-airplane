package rooms

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"classroom-arena/server/internal/config"
	"classroom-arena/server/internal/observability"
	"classroom-arena/server/internal/protocol"
	"classroom-arena/server/internal/sim"
)

type Manager struct {
	mu       sync.Mutex
	data     config.GameData
	index    *sim.SpatialIndex
	prng     *sim.PRNG
	rooms    map[string]*Room
	sessions map[string]*Session
	tokens   map[string]string
}

func NewManager(data config.GameData) *Manager {
	colliders := make([]sim.Aabb, 0, len(data.SolidColliders))
	for _, box := range data.SolidColliders {
		colliders = append(colliders, box)
	}
	return &Manager{
		data:     data,
		index:    sim.NewSpatialIndex(colliders),
		prng:     sim.NewPRNG(uint64(time.Now().UnixNano())),
		rooms:    make(map[string]*Room),
		sessions: make(map[string]*Session),
		tokens:   make(map[string]string),
	}
}

func (m *Manager) randomID(length int) string {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	var builder strings.Builder
	for i := 0; i < length; i++ {
		var buf [1]byte
		_, _ = rand.Read(buf[:])
		builder.WriteByte(alphabet[int(buf[0])%len(alphabet)])
	}
	return builder.String()
}

func (m *Manager) send(session *Session, message any) {
	if session == nil || session.Client == nil || !session.Connected {
		return
	}
	payload, err := protocol.Encode(message)
	if err != nil {
		return
	}
	if err := session.Client.Send(payload); err != nil {
		observability.DroppedSends.Add(1)
	}
}

func (m *Manager) sendRoom(room *Room, message any) {
	payload, err := protocol.Encode(message)
	if err != nil {
		return
	}
	for _, session := range room.Players {
		if session.Connected && session.Client != nil {
			if err := session.Client.Send(payload); err != nil {
				observability.DroppedSends.Add(1)
			}
		}
	}
}

func (m *Manager) broadcastRoomState(room *Room) {
	m.sendRoom(room, protocol.RoomState{
		Type: "room_state",
		Room: room.publicInfo(nowMillis()),
	})
}

func (m *Manager) Welcome(client Client) *Session {
	m.mu.Lock()
	defer m.mu.Unlock()
	id := m.randomID(12)
	token := m.randomID(24)
	session := &Session{
		ID: id, Token: token, Name: "玩家", PlaneID: m.data.Planes[0].ID,
		Client: client, Connected: true,
	}
	m.sessions[id] = session
	m.tokens[token] = id
	m.send(session, protocol.Welcome{
		Type: "welcome", PlayerID: id, Token: token,
		ServerTime: nowMillis(), TickRate: m.data.TickRate,
	})
	observability.Connections.Add(1)
	return session
}

func (m *Manager) Reconnect(client Client, token string) (*Session, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	id, ok := m.tokens[token]
	if !ok {
		return nil, false
	}
	session := m.sessions[id]
	if session == nil {
		return nil, false
	}
	// 不主动关闭旧连接：旧连接的 DropClient 会比对 Client 指针，
	// 只有它仍是当前连接时才会把会话标记为离线，避免重连竞态。
	session.Client = client
	session.Connected = true
	m.send(session, protocol.Welcome{
		Type: "welcome", PlayerID: session.ID, Token: session.Token,
		ServerTime: nowMillis(), TickRate: m.data.TickRate,
	})
	if room := m.rooms[session.RoomCode]; room != nil {
		m.broadcastRoomState(room)
	}
	return session, true
}

func (m *Manager) SetName(session *Session, name string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	name = strings.TrimSpace(name)
	if len([]rune(name)) > 16 {
		name = string([]rune(name)[:16])
	}
	if name != "" {
		session.Name = name
	}
	if room := m.rooms[session.RoomCode]; room != nil {
		m.broadcastRoomState(room)
	}
}

func (m *Manager) CreateRoom(session *Session, roomName string) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if session.RoomCode != "" {
		if room := m.rooms[session.RoomCode]; room != nil {
			m.leaveRoomLocked(session, room)
		}
	}
	code := m.randomID(m.data.RoomCodeLength)
	for m.rooms[code] != nil {
		code = m.randomID(m.data.RoomCodeLength)
	}
	roomName = strings.TrimSpace(roomName)
	if roomName == "" {
		roomName = "燕京小学空战"
	}
	if len([]rune(roomName)) > 24 {
		roomName = string([]rune(roomName)[:24])
	}
	ctx, cancel := context.WithCancel(context.Background())
	room := &Room{
		Code: code, Name: roomName, State: "lobby",
		Players: map[string]*Session{session.ID: session},
		cancel:  cancel,
	}
	m.rooms[code] = room
	session.RoomCode = code
	session.Ready = false
	m.resetPlayerLocked(session, room, 0)
	m.broadcastRoomState(room)
	m.sendRoomListLocked()
	go m.runActor(ctx, room)
	observability.RoomsCreated.Add(1)
	return code, nil
}

func (m *Manager) JoinRoom(session *Session, code string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	code = strings.ToUpper(strings.TrimSpace(code))
	room := m.rooms[code]
	if room == nil {
		return fmt.Errorf("房间不存在")
	}
	if len(room.Players) >= m.data.MaxPlayers {
		return fmt.Errorf("房间已满")
	}
	if session.RoomCode == code {
		return nil
	}
	if room.State == StateFinished {
		return fmt.Errorf("对局已结束，请等待房内玩家重赛")
	}
	if session.RoomCode != "" {
		if old := m.rooms[session.RoomCode]; old != nil {
			m.leaveRoomLocked(session, old)
		}
	}
	room.Players[session.ID] = session
	session.RoomCode = code
	session.Ready = false
	m.resetPlayerLocked(session, room, 0)
	m.broadcastRoomState(room)
	m.sendRoomListLocked()
	return nil
}

func (m *Manager) SetPlane(session *Session, planeID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	valid := false
	for _, plane := range m.data.Planes {
		if plane.ID == planeID {
			valid = true
			break
		}
	}
	if !valid {
		return fmt.Errorf("未知机型")
	}
	session.PlaneID = planeID
	if room := m.rooms[session.RoomCode]; room != nil {
		m.broadcastRoomState(room)
	}
	return nil
}

func (m *Manager) SetReady(session *Session, ready bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	room := m.rooms[session.RoomCode]
	if room == nil || room.State != StateLobby {
		return
	}
	session.Ready = ready
	connected := 0
	allReady := true
	for _, player := range room.Players {
		if !player.Connected {
			continue
		}
		connected++
		if !player.Ready {
			allReady = false
		}
	}
	if connected >= 2 && allReady {
		now := nowMillis()
		room.State = StateCountdown
		room.StartsAt = now + 3000
		room.EndsAt = room.StartsAt + int64(m.data.MatchSeconds)*1000
		m.sendRoom(room, protocol.MatchStart{Type: "match_start", StartsAt: room.StartsAt, EndsAt: room.EndsAt})
	}
	m.broadcastRoomState(room)
}

/** 重赛：仅已结束的房间可用；重置全体玩家与计分，回到机库等待再次准备。 */
func (m *Manager) Rematch(session *Session) {
	m.mu.Lock()
	defer m.mu.Unlock()
	room := m.rooms[session.RoomCode]
	if room == nil || room.State != StateFinished {
		return
	}
	room.State = StateLobby
	room.StartsAt = 0
	room.EndsAt = 0
	room.Bullets = nil
	room.Events = nil
	for _, player := range room.Players {
		player.Ready = false
		player.Score = 0
		player.Kills = 0
		player.KillStreak = 0
		player.BestStreak = 0
		player.Deaths = 0
		player.Damage = 0
		// 新一局客户端输入序号从 1 重新开始，必须清零，否则新输入会被判为陈旧而丢弃
		player.LastInputSeq = 0
		m.resetPlayerLocked(player, room, 0)
	}
	m.broadcastRoomState(room)
	m.sendRoomListLocked()
}

func (m *Manager) SetInput(session *Session, input protocol.InputCommand) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if input.Seq <= session.LastInputSeq {
		return
	}
	session.LastInputSeq = input.Seq
	session.Input = protocol.InputCommand{
		Throttle: protocol.Clamp(input.Throttle, -1, 1),
		Pitch:    protocol.Clamp(input.Pitch, -1, 1),
		Yaw:      protocol.Clamp(input.Yaw, -1, 1),
		Roll:     protocol.Clamp(input.Roll, -1, 1),
		Fire:     input.Fire,
	}
}

func (m *Manager) ListRooms() []protocol.Room {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.listRoomsLocked()
}

func (m *Manager) listRoomsLocked() []protocol.Room {
	rooms := make([]protocol.Room, 0, len(m.rooms))
	for _, room := range m.rooms {
		connected := 0
		for _, session := range room.Players {
			if session.Connected {
				connected++
			}
		}
		rooms = append(rooms, protocol.Room{
			Code: room.Code, Name: room.Name, State: room.State, PlayerCount: connected,
		})
	}
	sort.Slice(rooms, func(i, j int) bool { return rooms[i].Code < rooms[j].Code })
	return rooms
}

/** 已结束的房间不再接受新玩家，只能由原成员重赛。 */
func (m *Manager) joinableLocked(room *Room) bool {
	return room.State != StateFinished && len(room.Players) < m.data.MaxPlayers
}

func (m *Manager) sendRoomListLocked() {
	payload, err := protocol.Encode(protocol.RoomList{Type: "room_list", Rooms: m.listRoomsLocked()})
	if err != nil {
		return
	}
	for _, session := range m.sessions {
		if session.Connected && session.RoomCode == "" && session.Client != nil {
			_ = session.Client.Send(payload)
		}
	}
}

func (m *Manager) Leave(session *Session) {
	m.mu.Lock()
	defer m.mu.Unlock()
	room := m.rooms[session.RoomCode]
	if room != nil {
		m.leaveRoomLocked(session, room)
	}
}

func (m *Manager) leaveRoomLocked(session *Session, room *Room) {
	if room.Players[session.ID] == nil {
		return
	}
	delete(room.Players, session.ID)
	session.RoomCode = ""
	session.Ready = false
	if len(room.Players) == 0 {
		delete(m.rooms, room.Code)
		if room.cancel != nil {
			room.cancel()
		}
		observability.RoomsClosed.Add(1)
	} else {
		m.broadcastRoomState(room)
	}
	m.sendRoomListLocked()
}

func (m *Manager) DropClient(client Client) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var found *Session
	for _, session := range m.sessions {
		if session.Client == client {
			found = session
			break
		}
	}
	if found == nil {
		return
	}
	found.Connected = false
	found.DisconnectedAt = nowMillis()
	if room := m.rooms[found.RoomCode]; room != nil {
		m.broadcastRoomState(room)
	}
	observability.Disconnects.Add(1)
	go m.pruneDisconnected(found)
}

func (m *Manager) pruneDisconnected(session *Session) {
	grace := int64(m.data.DisconnectGraceSeconds * 1000)
	for {
		time.Sleep(500 * time.Millisecond)
		m.mu.Lock()
		if session.Connected {
			m.mu.Unlock()
			return
		}
		if nowMillis()-session.DisconnectedAt < grace {
			m.mu.Unlock()
			continue
		}
		delete(m.sessions, session.ID)
		delete(m.tokens, session.Token)
		if room := m.rooms[session.RoomCode]; room != nil {
			m.leaveRoomLocked(session, room)
		}
		m.mu.Unlock()
		return
	}
}

func (m *Manager) resetPlayerLocked(session *Session, room *Room, now int64) {
	index := 0
	for id := range room.Players {
		if id == session.ID {
			break
		}
		index++
	}
	if index >= len(m.data.SpawnPoints) {
		index = index % len(m.data.SpawnPoints)
	}
	spawn := m.data.SpawnPoints[index]
	rotation := m.data.SpawnRotation
	if index < len(m.data.SpawnRotations) {
		rotation = m.data.SpawnRotations[index]
	}
	session.Body = sim.CreateFlightBody(spawn, rotation, true)
	session.HP = m.data.PlaneByID(session.PlaneID).HP
	session.Alive = true
	session.InvulnerableUntil = now + int64(m.data.SpawnInvulnerableSeconds*1000)
	session.RespawnAt = 0
	session.Input = protocol.InputCommand{}
	session.LastFireAt = 0
	session.LastCollisionAt = 0
}

// respawnInAirLocked 选取离所有存活敌人最远的室外重生点（空中巡航起飞），
// 避免复活即被贴脸集火；无室外点时退回教室出生点。
func (m *Manager) respawnInAirLocked(session *Session, room *Room, now int64) {
	if len(m.data.AirSpawnPoints) == 0 {
		m.resetPlayerLocked(session, room, now)
		return
	}
	best := 0
	bestDist := -1.0
	for i, point := range m.data.AirSpawnPoints {
		nearest := math.MaxFloat64
		for _, other := range room.Players {
			if other.ID == session.ID || !other.Alive || !other.Connected {
				continue
			}
			d := sim.Length(sim.Sub(point, other.Body.Position))
			if d < nearest {
				nearest = d
			}
		}
		if nearest > bestDist {
			bestDist = nearest
			best = i
		}
	}
	spawn := m.data.AirSpawnPoints[best]
	rotation := m.data.AirSpawnRotations[best%len(m.data.AirSpawnRotations)]
	plane := m.data.PlaneByID(session.PlaneID)
	body := sim.CreateFlightBody(spawn, rotation, false)
	// 空中重生：以巡航速度进场，给玩家留出操控与脱离时间
	body.Speed = plane.CruiseSpeed
	body.Velocity = sim.Scale(sim.ForwardFromQuat(body.Orientation), plane.CruiseSpeed)
	body.Throttle = 0.5
	session.Body = body
	session.HP = plane.HP
	session.Alive = true
	session.InvulnerableUntil = now + int64(m.data.SpawnInvulnerableSeconds*1000)
	session.RespawnAt = 0
	session.Input = protocol.InputCommand{}
	session.LastFireAt = 0
	session.LastCollisionAt = 0
}

func (m *Manager) Ping(client Client, at int64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, session := range m.sessions {
		if session.Client == client {
			m.send(session, protocol.Pong{Type: "pong", At: at, ServerTime: nowMillis()})
			return
		}
	}
}

func (m *Manager) SendRoomList(client Client) {
	rooms := m.ListRooms()
	payload, err := protocol.Encode(protocol.RoomList{Type: "room_list", Rooms: rooms})
	if err != nil {
		return
	}
	_ = client.Send(payload)
}

func (m *Manager) SendError(client Client, message string) {
	payload, err := json.Marshal(protocol.ErrorMessage{Type: "error", Message: message})
	if err != nil {
		return
	}
	_ = client.Send(payload)
}
