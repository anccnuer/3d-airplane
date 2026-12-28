package sim

import (
	"math"

	"classroom-arena/server/internal/config"
)

type FlightBody struct {
	Position Vec3
	Rotation Vec3
	Velocity Vec3
	Speed    float64
	Parked   bool
}

type InputCommand struct {
	Throttle float64
	Pitch    float64
	Yaw      float64
	Roll     float64
	Fire     bool
}

type CollisionResult struct {
	Position Vec3
	Normal   Vec3
	Hit      bool
}

func AdvanceFlight(body *FlightBody, input InputCommand, plane config.PlaneConfig, dt float64) {
	if body.Parked {
		if input.Throttle <= 0 {
			body.Velocity = Vec3{}
			body.Speed = 0
			return
		}
		body.Parked = false
		body.Speed = plane.MinSpeed
	}

	yawInput := Clamp(input.Yaw+input.Roll*0.18, -1, 1)
	body.Rotation[0] = WrapAngle(body.Rotation[0] - yawInput*plane.TurnRate*dt)
	body.Rotation[1] = Clamp(body.Rotation[1]+input.Pitch*plane.PitchRate*dt, -1.25, 1.25)

	targetRoll := Clamp(-input.Roll*0.65-yawInput*0.32, -0.9, 0.9)
	body.Rotation[2] = Lerp(body.Rotation[2], targetRoll, mathMin(1, dt*8))

	throttle := Clamp(input.Throttle, -1, 1)
	acceleration := plane.Acceleration
	if throttle < 0 {
		acceleration *= 1.5
	}
	body.Speed = Clamp(body.Speed+throttle*acceleration*dt, plane.MinSpeed, plane.MaxSpeed)

	forward := ForwardFromRotation(body.Rotation)
	body.Velocity = Scale(forward, body.Speed)
	body.Position = Add(body.Position, Scale(body.Velocity, dt))
}

func mathMin(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}

func ResolveSphereAabb(position Vec3, radius float64, box Aabb) CollisionResult {
	closest := Vec3{
		Clamp(position[0], box.Min[0], box.Max[0]),
		Clamp(position[1], box.Min[1], box.Max[1]),
		Clamp(position[2], box.Min[2], box.Max[2]),
	}
	delta := Sub(position, closest)
	distanceSq := Dot(delta, delta)
	if distanceSq > radius*radius {
		return CollisionResult{Position: position}
	}
	if distanceSq > 1e-8 {
		distance := math.Sqrt(distanceSq)
		normal := Scale(delta, 1/distance)
		return CollisionResult{
			Position: Add(position, Scale(normal, radius-distance)),
			Normal:   normal,
			Hit:      true,
		}
	}
	faces := []struct {
		distance float64
		normal   Vec3
	}{
		{position[0] - box.Min[0], Vec3{-1, 0, 0}},
		{box.Max[0] - position[0], Vec3{1, 0, 0}},
		{position[1] - box.Min[1], Vec3{0, -1, 0}},
		{box.Max[1] - position[1], Vec3{0, 1, 0}},
		{position[2] - box.Min[2], Vec3{0, 0, -1}},
		{box.Max[2] - position[2], Vec3{0, 0, 1}},
	}
	nearest := faces[0]
	for _, face := range faces[1:] {
		if face.distance < nearest.distance {
			nearest = face
		}
	}
	return CollisionResult{
		Position: Add(position, Scale(nearest.normal, nearest.distance+radius)),
		Normal:   nearest.normal,
		Hit:      true,
	}
}

func ClampToWorld(position Vec3, radius float64, g config.GameData) CollisionResult {
	result := CollisionResult{Position: position}
	minX := -g.Campus.Width/2 + radius
	maxX := g.Campus.Width/2 - radius
	minZ := -g.Campus.Depth/2 + radius
	maxZ := g.Campus.Depth/2 - radius
	minY := g.MinFlightHeight
	maxY := g.Campus.Height - radius
	if result.Position[0] < minX {
		result.Position[0], result.Normal, result.Hit = minX, Vec3{1, 0, 0}, true
	} else if result.Position[0] > maxX {
		result.Position[0], result.Normal, result.Hit = maxX, Vec3{-1, 0, 0}, true
	}
	if result.Position[1] < minY {
		result.Position[1], result.Normal, result.Hit = minY, Vec3{0, 1, 0}, true
	} else if result.Position[1] > maxY {
		result.Position[1], result.Normal, result.Hit = maxY, Vec3{0, -1, 0}, true
	}
	if result.Position[2] < minZ {
		result.Position[2], result.Normal, result.Hit = minZ, Vec3{0, 0, 1}, true
	} else if result.Position[2] > maxZ {
		result.Position[2], result.Normal, result.Hit = maxZ, Vec3{0, 0, -1}, true
	}
	return result
}

func ResolveDeskCollisions(body *FlightBody, radius float64, g config.GameData, index *SpatialIndex) bool {
	collided := false
	for _, desk := range g.DeskColliders {
		result := ResolveSphereAabb(body.Position, radius, desk)
		if !result.Hit {
			continue
		}
		body.Position = result.Position
		body.Speed *= 0.82
		collided = true
	}
	nearby := index.Query(body.Position, radius+1.5)
	for _, box := range nearby {
		result := ResolveSphereAabb(body.Position, radius, box)
		if !result.Hit {
			continue
		}
		body.Position = result.Position
		collided = true
	}
	return collided
}

func BulletHitsWorld(position Vec3, g config.GameData) bool {
	return position[0] < -g.Campus.Width/2 || position[0] > g.Campus.Width/2 ||
		position[1] < 0 || position[1] > g.Campus.Height ||
		position[2] < -g.Campus.Depth/2 || position[2] > g.Campus.Depth/2
}
