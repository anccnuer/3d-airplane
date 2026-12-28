package rooms

import (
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
	if !before.Players[0].Parked {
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
	if snapshot.Players[0].Parked {
		t.Fatal("player should take off after throttle")
	}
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
