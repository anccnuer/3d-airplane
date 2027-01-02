package rooms

import (
	"encoding/json"
	"testing"
	"time"

	"classroom-arena/server/internal/config"
	"classroom-arena/server/internal/protocol"
)

type fakeClient struct {
	id       string
	messages [][]byte
}

func (c *fakeClient) ID() string { return c.id }
func (c *fakeClient) Send(payload []byte) error {
	c.messages = append(c.messages, append([]byte(nil), payload...))
	return nil
}
func (c *fakeClient) Close() {}

func TestRoomLifecycleAndSnapshot(t *testing.T) {
	data, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	manager := NewManager(data)
	c1, c2 := &fakeClient{id: "1"}, &fakeClient{id: "2"}
	s1 := manager.Welcome(c1)
	s2 := manager.Welcome(c2)
	code, err := manager.CreateRoom(s1, "Test")
	if err != nil || code == "" {
		t.Fatalf("create room: %v", err)
	}
	if err := manager.JoinRoom(s2, code); err != nil {
		t.Fatalf("join room: %v", err)
	}
	manager.SetReady(s1, true)
	manager.SetReady(s2, true)
	room := manager.rooms[code]
	if room.State != "countdown" {
		t.Fatalf("expected countdown, got %s", room.State)
	}
	room.StartsAt = time.Now().UnixMilli() - 1
	manager.tick(room)
	if room.State != "playing" {
		t.Fatalf("expected playing, got %s", room.State)
	}
	before := manager.buildSnapshot(room, time.Now().UnixMilli())
	beforeP1 := findPlayer(before, s1.ID)
	if beforeP1 == nil || !beforeP1.Parked {
		t.Fatal("player should start parked")
	}
	manager.SetInput(s1, protocol.InputCommand{Seq: 1, Throttle: 1})
	manager.tick(room)
	if len(room.Bullets) != 0 {
		t.Fatalf("unexpected bullets")
	}
	snapshot := manager.buildSnapshot(room, time.Now().UnixMilli())
	if len(snapshot.Players) != 2 {
		t.Fatalf("expected 2 players in snapshot, got %d", len(snapshot.Players))
	}
	afterP1 := findPlayer(snapshot, s1.ID)
	if afterP1 == nil {
		t.Fatal("player missing from snapshot")
	}
	if afterP1.Parked {
		t.Fatal("player should take off after throttle")
	}
}

// findPlayer 按 ID 定位快照中的玩家；快照顺序来自 map 遍历，不可依赖下标。
func findPlayer(snapshot protocol.Snapshot, id string) *protocol.PlayerState {
	for i := range snapshot.Players {
		if snapshot.Players[i].ID == id {
			return &snapshot.Players[i]
		}
	}
	return nil
}

func TestInputSequenceRejectsStale(t *testing.T) {
	data, _ := config.Load()
	manager := NewManager(data)
	session := manager.Welcome(&fakeClient{id: "x"})
	manager.SetInput(session, protocol.InputCommand{Seq: 5, Throttle: 1})
	manager.SetInput(session, protocol.InputCommand{Seq: 3, Throttle: -1})
	if session.Input.Throttle != 1 {
		t.Fatalf("stale input accepted: %+v", session.Input)
	}
}

func TestFinishStopsSnapshotsAndRematchResets(t *testing.T) {
	data, _ := config.Load()
	manager := NewManager(data)
	c1, c2 := &fakeClient{id: "1"}, &fakeClient{id: "2"}
	s1 := manager.Welcome(c1)
	s2 := manager.Welcome(c2)
	code, _ := manager.CreateRoom(s1, "Test")
	_ = manager.JoinRoom(s2, code)
	manager.SetReady(s1, true)
	manager.SetReady(s2, true)
	room := manager.rooms[code]
	room.StartsAt = time.Now().UnixMilli() - 1
	manager.tick(room)
	if room.State != StatePlaying {
		t.Fatalf("expected playing, got %s", room.State)
	}
	room.EndsAt = time.Now().UnixMilli() - 1
	before := c1.messages
	manager.tick(room)
	if room.State != StateFinished {
		t.Fatalf("expected finished, got %s", room.State)
	}
	// 结束后不应再广播快照
	snapshotsAfterFinish := 0
	for _, raw := range c1.messages[len(before):] {
		if string(raw) != "" && jsonType(raw) == "snapshot" {
			snapshotsAfterFinish++
		}
	}
	if snapshotsAfterFinish != 0 {
		t.Fatalf("expected no snapshot after finish, got %d", snapshotsAfterFinish)
	}
	// 已结束的房间不可加入
	late := manager.Welcome(&fakeClient{id: "3"})
	if err := manager.JoinRoom(late, code); err == nil {
		t.Fatal("finished room should reject new players")
	}
	// 重赛回到机库并清空比分
	s1.Kills, s1.Score = 3, 3
	manager.Rematch(s1)
	if room.State != StateLobby || s1.Kills != 0 || s1.Score != 0 || s1.Ready {
		t.Fatalf("rematch did not reset: %+v", room.State)
	}
}

func jsonType(raw []byte) string {
	var v struct {
		Type string `json:"type"`
	}
	_ = json.Unmarshal(raw, &v)
	return v.Type
}

func TestReconnectIgnoresStaleClientDrop(t *testing.T) {
	data, _ := config.Load()
	manager := NewManager(data)
	old := &fakeClient{id: "old"}
	session := manager.Welcome(old)
	token := session.Token
	roomCode, _ := manager.CreateRoom(session, "Test")
	next := &fakeClient{id: "new"}
	attached, ok := manager.Reconnect(next, token)
	if !ok || attached != session {
		t.Fatal("reconnect failed")
	}
	// 旧连接随后断开，不应把新会话标记为离线
	manager.DropClient(old)
	if !session.Connected || session.Client != next {
		t.Fatalf("stale drop marked session offline")
	}
	if manager.rooms[roomCode] == nil {
		t.Fatal("room lost")
	}
}

func TestDropClientIgnoresStaleClientObject(t *testing.T) {
	data, _ := config.Load()
	manager := NewManager(data)
	old := &fakeClient{id: "old"}
	session := manager.Welcome(old)
	next := &fakeClient{id: "new"}
	if _, ok := manager.Reconnect(next, session.Token); !ok {
		t.Fatal("reconnect failed")
	}
	// 旧连接对象直接调用 DropClient，应与新连接无关
	manager.DropClient(old)
	if !session.Connected || session.Client != next {
		t.Fatal("old client drop affected new session")
	}
}

func TestRematchResetsInputSequence(t *testing.T) {
	data, _ := config.Load()
	manager := NewManager(data)
	s1 := manager.Welcome(&fakeClient{id: "1"})
	s2 := manager.Welcome(&fakeClient{id: "2"})
	code, _ := manager.CreateRoom(s1, "Test")
	_ = manager.JoinRoom(s2, code)
	room := manager.rooms[code]
	manager.SetReady(s1, true)
	manager.SetReady(s2, true)
	room.StartsAt = time.Now().UnixMilli() - 1
	manager.tick(room)
	manager.SetInput(s1, protocol.InputCommand{Seq: 500, Throttle: 1})
	room.EndsAt = time.Now().UnixMilli() - 1
	manager.tick(room)
	manager.Rematch(s1)
	if s1.LastInputSeq != 0 {
		t.Fatalf("rematch should reset LastInputSeq, got %d", s1.LastInputSeq)
	}
	manager.SetReady(s1, true)
	manager.SetReady(s2, true)
	room.StartsAt = time.Now().UnixMilli() - 1
	manager.tick(room)
	manager.SetInput(s1, protocol.InputCommand{Seq: 1, Throttle: 1})
	if s1.Input.Throttle != 1 {
		t.Fatal("input after rematch should be accepted")
	}
}
