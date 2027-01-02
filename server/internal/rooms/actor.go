package rooms

import (
	"context"
	"math"
	"sort"
	"time"

	"classroom-arena/server/internal/observability"
	"classroom-arena/server/internal/protocol"
	"classroom-arena/server/internal/sim"
)

const bulletTTL = 2.2

// 计分：击坠得分与连续击坠加成。
const (
	scoreKill    = 100
	scoreCollide = 0
)

func (m *Manager) runActor(ctx context.Context, room *Room) {
	ticker := time.NewTicker(time.Second / time.Duration(m.data.TickRate))
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			m.tick(room)
		}
	}
}

func (m *Manager) tick(room *Room) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(room.Players) == 0 {
		return
	}
	start := time.Now()
	now := nowMillis()
	dt := 1 / float64(m.data.TickRate)
	room.Tick++

	if room.State == StateCountdown && now >= room.StartsAt {
		room.State = StatePlaying
		for _, session := range room.Players {
			m.resetPlayerLocked(session, room, now)
		}
		m.broadcastRoomState(room)
	}

	if room.State == StatePlaying {
		m.stepPlayers(room, now, dt)
		m.stepBullets(room, now, dt)
		m.stepRespawns(room, now)
		if now >= room.EndsAt {
			m.finishMatch(room)
			return
		}
	}
	// 仅在对局与倒计时中广播快照；机库/结算/结束态不产生快照。
	if room.State != StatePlaying && room.State != StateCountdown {
		return
	}

	snapshot := m.buildSnapshot(room, now)
	payload, err := protocol.Encode(snapshot)
	if err == nil {
		for _, session := range room.Players {
			if session.Connected && session.Client != nil {
				if sendErr := session.Client.Send(payload); sendErr == nil {
					observability.SnapshotSends.Add(1)
					observability.SnapshotBytes.Add(int64(len(payload)))
				} else {
					observability.DroppedSends.Add(1)
				}
			}
		}
	}

	if len(room.Events) > 0 {
		events := protocol.GameEvents{Type: "game_events", Events: append([]protocol.GameEvent(nil), room.Events...)}
		room.Events = room.Events[:0]
		m.sendRoom(room, events)
	}

	observability.Ticks.Add(1)
	if time.Since(start) > 8*time.Millisecond {
		observability.SlowTicks.Add(1)
	}
}

func (m *Manager) stepPlayers(room *Room, now int64, dt float64) {
	for _, session := range room.Players {
		if !session.Connected || !session.Alive {
			continue
		}
		plane := m.data.PlaneByID(session.PlaneID)
		input := sim.InputCommand{
			Throttle: session.Input.Throttle,
			Pitch:    session.Input.Pitch,
			Yaw:      session.Input.Yaw,
			Roll:     session.Input.Roll,
			Fire:     session.Input.Fire,
		}
		sim.AdvanceFlight(&session.Body, input, plane, dt)
		bounded := sim.ClampToWorld(session.Body.Position, m.data.PlayerRadius, m.data)
		session.Body.Position = bounded.Position
		hit := sim.ResolveDeskCollisions(&session.Body, m.data.PlayerRadius, m.data, m.index)
		if hit {
			// 擦撞实体：速度损失 + 机身受扰动（给视觉反馈，不立即扣血）
			session.Body.Speed *= 0.9
		}
		if hit && now-session.LastCollisionAt > m.data.CollisionCooldownMs {
			session.LastCollisionAt = now
			session.HP -= m.data.CollisionDamage
			pos := session.Body.Position
			room.emit("collision", now, nil, protocol.StringPtr(session.ID), &pos, nil)
			if session.HP <= 0 {
				m.killPlayer(room, session, nil, now)
			}
		}
		if !session.Alive || !session.Input.Fire || session.Body.Parked {
			continue
		}
		interval := int64(1000 / math.Max(1, plane.FireRate))
		if now-session.LastFireAt < interval {
			continue
		}
		session.LastFireAt = now
		forward := sim.ForwardFromQuat(session.Body.Orientation)
		pos := sim.Add(session.Body.Position, sim.Scale(forward, 1.6))
		room.NextEventID++
		bullet := &Bullet{
			ID: room.NextEventID, OwnerID: session.ID,
			Position: pos, Direction: forward,
			Speed: plane.BulletSpeed, Damage: plane.Damage, TTL: bulletTTL,
		}
		if m.index.SegmentHitsSolid(session.Body.Position, pos, m.data.BulletRadius) {
			room.emit("collision", now, nil, nil, &pos, nil)
		} else {
			room.Bullets = append(room.Bullets, bullet)
		}
		room.emit("fire", now, protocol.StringPtr(session.ID), nil, &session.Body.Position, nil)
	}
}

func (m *Manager) stepBullets(room *Room, now int64, dt float64) {
	remaining := room.Bullets[:0]
	for _, bullet := range room.Bullets {
		from := bullet.Position
		to := sim.Add(from, sim.Scale(bullet.Direction, bullet.Speed*dt))
		bullet.Position = to
		bullet.TTL -= dt
		if bullet.TTL <= 0 || sim.BulletHitsWorld(to, m.data) {
			continue
		}
		if m.index.SegmentHitsSolid(from, to, m.data.BulletRadius) {
			room.emit("collision", now, nil, nil, &to, nil)
			continue
		}
		hitTarget := false
		for _, target := range room.Players {
			if !target.Alive || target.ID == bullet.OwnerID || now < target.InvulnerableUntil {
				continue
			}
			// 线段扫掠：子弹本 tick 走过的整段路径到目标的最近距离
			if sim.DistancePointToSegment(target.Body.Position, from, to) > m.data.PlayerRadius+m.data.BulletRadius {
				continue
			}
			damage := math.Min(target.HP, bullet.Damage)
			target.HP -= damage
			if owner := room.Players[bullet.OwnerID]; owner != nil {
				owner.Damage += int(damage)
			}
			room.emit("hit", now, protocol.StringPtr(bullet.OwnerID),
				protocol.StringPtr(target.ID), &to, nil)
			if target.HP <= 0 {
				m.killPlayer(room, target, room.Players[bullet.OwnerID], now)
			}
			hitTarget = true
			break
		}
		if !hitTarget {
			remaining = append(remaining, bullet)
		}
	}
	room.Bullets = remaining
}

func (m *Manager) killPlayer(room *Room, target *Session, killer *Session, now int64) {
	target.Alive = false
	target.HP = 0
	target.Deaths++
	target.KillStreak = 0
	target.Body.Velocity = sim.Vec3{}
	target.Body.Speed = 0
	target.RespawnAt = now + int64(m.data.RespawnSeconds*1000)
	pos := target.Body.Position
	var text *string
	if killer != nil {
		killer.Kills++
		killer.KillStreak++
		if killer.KillStreak > killer.BestStreak {
			killer.BestStreak = killer.KillStreak
		}
		// 连杀加成：每多一次击杀 +25
		killer.Score += scoreKill + (killer.KillStreak-1)*25
		message := killer.Name + " 击坠了 " + target.Name
		text = protocol.StringPtr(message)
	} else {
		message := target.Name + " 撞毁"
		text = protocol.StringPtr(message)
	}
	room.emit("kill", now, nil, protocol.StringPtr(target.ID), &pos, text)
}

func (m *Manager) stepRespawns(room *Room, now int64) {
	for _, session := range room.Players {
		if session.Alive || now < session.RespawnAt {
			continue
		}
		m.respawnInAirLocked(session, room, now)
		pos := session.Body.Position
		room.emit("respawn", now, nil, protocol.StringPtr(session.ID), &pos, nil)
	}
}

func (m *Manager) finishMatch(room *Room) {
	room.State = StateFinished
	room.Bullets = nil
	room.Events = nil
	standings := make([]protocol.Standing, 0, len(room.Players))
	for _, session := range room.Players {
		standings = append(standings, protocol.Standing{
			ID: session.ID, Name: session.Name, PlaneID: session.PlaneID,
			Score: session.Score, Kills: session.Kills, Deaths: session.Deaths, Damage: session.Damage,
			BestStreak: session.BestStreak,
		})
	}
	sort.Slice(standings, func(i, j int) bool {
		if standings[i].Score != standings[j].Score {
			return standings[i].Score > standings[j].Score
		}
		if standings[i].Kills != standings[j].Kills {
			return standings[i].Kills > standings[j].Kills
		}
		return standings[i].Damage > standings[j].Damage
	})
	m.sendRoom(room, protocol.Result{
		Type: "result", Standings: standings,
		DurationSeconds: m.data.MatchSeconds,
	})
	m.broadcastRoomState(room)
	m.sendRoomListLocked()
}

func (m *Manager) buildSnapshot(room *Room, now int64) protocol.Snapshot {
	players := make([]protocol.PlayerState, 0, len(room.Players))
	for _, session := range room.Players {
		players = append(players, protocol.PlayerState{
			ID:                session.ID,
			Position:          session.Body.Position,
			Orientation:       session.Body.Orientation,
			Velocity:          session.Body.Velocity,
			Speed:             session.Body.Speed,
			Throttle:          session.Body.Throttle,
			HP:                session.HP,
			Alive:             session.Alive,
			InvulnerableUntil: session.InvulnerableUntil,
			RespawnAt:         session.RespawnAt,
			Parked:            session.Body.Parked,
		})
	}
	bullets := make([]protocol.BulletState, 0, len(room.Bullets))
	for _, bullet := range room.Bullets {
		bullets = append(bullets, protocol.BulletState{
			ID: bullet.ID, OwnerID: bullet.OwnerID,
			Position: bullet.Position, Direction: bullet.Direction,
		})
	}
	return protocol.Snapshot{
		Type: "snapshot", Tick: room.Tick, ServerTime: now,
		Players: players, Bullets: bullets,
	}
}
