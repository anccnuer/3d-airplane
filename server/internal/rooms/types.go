package rooms

import (
	"context"
	"time"

	"classroom-arena/server/internal/protocol"
	"classroom-arena/server/internal/sim"
)

type Client interface {
	ID() string
	Send(payload []byte) error
	Close()
}

type Session struct {
	ID             string
	Token          string
	Name           string
	PlaneID        string
	Client         Client
	RoomCode       string
	Ready          bool
	Connected      bool
	DisconnectedAt int64

	Input        protocol.InputCommand
	LastInputSeq int64
	LastFireAt   int64

	Body              sim.FlightBody
	HP                float64
	Alive             bool
	InvulnerableUntil int64
	RespawnAt         int64
	LastCollisionAt   int64
	Score             int
	Kills             int
	KillStreak        int
	BestStreak        int
	Deaths            int
	Damage            int
}

type Bullet struct {
	ID        int64
	OwnerID   string
	Position  sim.Vec3
	Direction sim.Vec3
	Speed     float64
	Damage    float64
	TTL       float64
}

type Room struct {
	Code        string
	Name        string
	State       string
	Players     map[string]*Session
	StartsAt    int64
	EndsAt      int64
	Tick        int64
	NextEventID int64
	Bullets     []*Bullet
	Events      []protocol.GameEvent
	cancel      context.CancelFunc
}

// 房间状态常量。
const (
	StateLobby     = "lobby"
	StateCountdown = "countdown"
	StatePlaying   = "playing"
	StateFinished  = "finished"
)

func (room *Room) publicInfo(now int64) protocol.RoomInfo {
	players := make([]protocol.PublicPlayer, 0, len(room.Players))
	for _, session := range room.Players {
		players = append(players, protocol.PublicPlayer{
			ID:        session.ID,
			Name:      session.Name,
			PlaneID:   session.PlaneID,
			Ready:     session.Ready,
			Connected: session.Connected,
			HP:        int(session.HP),
			Alive:     session.Alive,
			Score:     session.Score,
			Kills:     session.Kills,
			Deaths:    session.Deaths,
			Damage:    session.Damage,
		})
	}
	var starts, ends *int64
	if room.State == "countdown" {
		value := room.StartsAt
		starts = &value
	}
	if room.State == "playing" || room.State == "finished" {
		value := room.EndsAt
		ends = &value
	}
	_ = now
	return protocol.RoomInfo{
		Code: room.Code, Name: room.Name, State: room.State,
		Players: players, StartsAt: starts, EndsAt: ends,
	}
}

func (room *Room) emit(eventType string, now int64, source, target *string, position *sim.Vec3, text *string) {
	room.NextEventID++
	var pos *protocol.Vec3
	if position != nil {
		value := protocol.Vec3(*position)
		pos = &value
	}
	room.Events = append(room.Events, protocol.GameEvent{
		ID: room.NextEventID, Type: eventType, At: now,
		SourceID: source, TargetID: target, Position: pos, Text: text,
	})
}

func nowMillis() int64 { return time.Now().UnixMilli() }
