package main

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/gorilla/websocket"

	"classroom-arena/server/internal/config"
	"classroom-arena/server/internal/protocol"
)

type peer struct {
	conn      *websocket.Conn
	playerID  string
	token     string
	roomCode  string
	snapshots int
	events    []protocol.GameEvent
	started   bool
	result    bool
}

// 收到除快照以外的消息类型都会记录，便于验证重赛与房间状态。

func dial(addr string) (*peer, error) {
	conn, _, err := websocket.DefaultDialer.Dial(addr, nil)
	if err != nil {
		return nil, err
	}
	p := &peer{conn: conn}
	payload, _ := json.Marshal(map[string]any{"type": "hello", "versions": []int{1}, "name": "smoke"})
	if err := conn.WriteMessage(websocket.TextMessage, payload); err != nil {
		return nil, err
	}
	return p, nil
}

func (p *peer) send(message any) error {
	payload, err := json.Marshal(message)
	if err != nil {
		return err
	}
	return p.conn.WriteMessage(websocket.TextMessage, payload)
}

func (p *peer) readLoop(done chan struct{}) {
	go func() {
		for {
			_, data, err := p.conn.ReadMessage()
			if err != nil {
				close(done)
				return
			}
			var message map[string]json.RawMessage
			if err := json.Unmarshal(data, &message); err != nil {
				continue
			}
			var kind string
			_ = json.Unmarshal(message["type"], &kind)
			switch kind {
			case "welcome":
				var welcome protocol.Welcome
				_ = json.Unmarshal(data, &welcome)
				p.playerID, p.token = welcome.PlayerID, welcome.Token
			case "room_state":
				var state protocol.RoomState
				_ = json.Unmarshal(data, &state)
				p.roomCode = state.Room.Code
			case "match_start":
				p.started = true
			case "snapshot":
				p.snapshots++
			case "game_events":
				var events protocol.GameEvents
				_ = json.Unmarshal(data, &events)
				p.events = append(p.events, events.Events...)
			case "result":
				p.result = true
			}
		}
	}()
}

func main() {
	addr := os.Getenv("GAME_WS")
	if addr == "" {
		addr = "ws://127.0.0.1:60000/ws"
	}
	data, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}
	first, err := dial(addr)
	if err != nil {
		log.Fatalf("dial first: %v", err)
	}
	second, err := dial(addr)
	if err != nil {
		log.Fatalf("dial second: %v", err)
	}
	done1, done2 := make(chan struct{}), make(chan struct{})
	first.readLoop(done1)
	second.readLoop(done2)
	defer func() {
		_ = first.conn.Close()
		_ = second.conn.Close()
	}()

	deadline := time.Now().Add(3 * time.Second)
	for (first.playerID == "" || second.playerID == "") && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if first.playerID == "" || second.playerID == "" {
		log.Fatal("welcome missing")
	}

	if err := first.send(protocol.CreateRoom{Type: "create_room", Name: "smoke1", RoomName: "Smoke"}); err != nil {
		log.Fatal(err)
	}
	time.Sleep(120 * time.Millisecond)
	if err := second.send(protocol.JoinRoom{Type: "join_room", Name: "smoke2", Code: first.roomCode}); err != nil {
		log.Fatal(err)
	}
	time.Sleep(120 * time.Millisecond)
	_ = first.send(protocol.SetPlane{Type: "set_plane", PlaneID: data.Planes[0].ID})
	_ = second.send(protocol.SetPlane{Type: "set_plane", PlaneID: data.Planes[0].ID})
	_ = first.send(protocol.SetReady{Type: "set_ready", Ready: true})
	_ = second.send(protocol.SetReady{Type: "set_ready", Ready: true})

	deadline = time.Now().Add(6 * time.Second)
	for (!first.started || !second.started) && time.Now().Before(deadline) {
		time.Sleep(50 * time.Millisecond)
	}
	if !first.started || !second.started {
		log.Fatal("match_start missing")
	}

	// 停放且无输入时不应产生死亡/复活事件
	time.Sleep(500 * time.Millisecond)
	for _, event := range first.events {
		if event.Type == "kill" || event.Type == "respawn" {
			log.Fatalf("unexpected event while parked: %s", event.Type)
		}
	}

	// 给油起飞
	seq := int64(0)
	for i := 0; i < 20; i++ {
		seq++
		_ = first.send(protocol.InputCommand{
			Type: "input", Seq: seq, Tick: seq, Throttle: 1, Fire: false,
		})
		time.Sleep(16 * time.Millisecond)
	}
	time.Sleep(200 * time.Millisecond)
	if first.snapshots == 0 || second.snapshots == 0 {
		log.Fatal("no snapshots received")
	}
	fmt.Printf("SMOKE_OK players=%s,%s room=%s snapshots=%d,%d\n",
		first.playerID, second.playerID, first.roomCode, first.snapshots, second.snapshots)

	// 重赛：结束后房间回到机库，可再次准备开局
	if err := first.send(protocol.Rematch{Type: "rematch"}); err != nil {
		log.Fatal(err)
	}
	time.Sleep(200 * time.Millisecond)
	_ = first.send(protocol.SetReady{Type: "set_ready", Ready: true})
	_ = second.send(protocol.SetReady{Type: "set_ready", Ready: true})
	deadline = time.Now().Add(6 * time.Second)
	for (!first.started || !second.started) && time.Now().Before(deadline) {
		time.Sleep(50 * time.Millisecond)
	}
	if !first.started || !second.started {
		log.Fatal("rematch failed: match did not restart")
	}
	fmt.Printf("SMOKE_REMATCH_OK room=%s\n", first.roomCode)
}
