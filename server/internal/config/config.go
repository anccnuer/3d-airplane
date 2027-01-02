package config

import (
	_ "embed"
	"encoding/json"
	"sync"
)

//go:embed game_data.json
var gameDataJSON []byte

type Vec3 = [3]float64
type Aabb struct {
	Min Vec3 `json:"min"`
	Max Vec3 `json:"max"`
}

type World struct {
	Width         float64 `json:"width"`
	Depth         float64 `json:"depth"`
	Height        float64 `json:"height"`
	WallThickness float64 `json:"wallThickness"`
}

type Campus struct {
	Width  float64 `json:"width"`
	Depth  float64 `json:"depth"`
	Height float64 `json:"height"`
}

type WindowOpening struct {
	Side   string  `json:"side"`
	X      float64 `json:"x"`
	Z      float64 `json:"z"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
	XMin   float64 `json:"xMin"`
	XMax   float64 `json:"xMax"`
	ZMin   float64 `json:"zMin"`
	ZMax   float64 `json:"zMax"`
	YMin   float64 `json:"yMin"`
	YMax   float64 `json:"yMax"`
}

type PlaneConfig struct {
	ID               string  `json:"id"`
	Name             string  `json:"name"`
	Role             string  `json:"role"`
	Description      string  `json:"description"`
	Color            string  `json:"color"`
	Model            string  `json:"model"`
	StallSpeed       float64 `json:"stallSpeed"`
	CruiseSpeed      float64 `json:"cruiseSpeed"`
	MaxSpeed         float64 `json:"maxSpeed"`
	ThrottleResponse float64 `json:"throttleResponse"`
	Thrust           float64 `json:"thrust"`
	PitchAccel       float64 `json:"pitchAccel"`
	PitchRate        float64 `json:"pitchRate"`
	RollAccel        float64 `json:"rollAccel"`
	RollRate         float64 `json:"rollRate"`
	YawAccel         float64 `json:"yawAccel"`
	YawRate          float64 `json:"yawRate"`
	Inertia          float64 `json:"inertia"`
	HP               float64 `json:"hp"`
	Damage           float64 `json:"damage"`
	FireRate         float64 `json:"fireRate"`
	BulletSpeed      float64 `json:"bulletSpeed"`
	Wingspan         float64 `json:"wingspan"`
}

type GameData struct {
	TickRate                 int           `json:"tickRate"`
	MatchSeconds             int           `json:"matchSeconds"`
	RespawnSeconds           float64       `json:"respawnSeconds"`
	SpawnInvulnerableSeconds float64       `json:"spawnInvulnerableSeconds"`
	DisconnectGraceSeconds   float64       `json:"disconnectGraceSeconds"`
	MaxPlayers               int           `json:"maxPlayers"`
	RoomCodeLength           int           `json:"roomCodeLength"`
	World                    World         `json:"world"`
	Campus                   Campus        `json:"campus"`
	MinFlightHeight          float64       `json:"minFlightHeight"`
	PlayerRadius             float64       `json:"playerRadius"`
	BulletRadius             float64       `json:"bulletRadius"`
	CollisionDamage          float64       `json:"collisionDamage"`
	CollisionCooldownMs      int64         `json:"collisionCooldownMs"`
	SpawnRotation            Vec3          `json:"spawnRotation"`
	SpawnRotations           []Vec3        `json:"spawnRotations"`
	WindowOpening            WindowOpening `json:"windowOpening"`
	SpawnPoints              []Vec3        `json:"spawnPoints"`
	AirSpawnPoints           []Vec3        `json:"airSpawnPoints"`
	AirSpawnRotations        []Vec3        `json:"airSpawnRotations"`
	DeskColliders            []Aabb        `json:"deskColliders"`
	SolidColliders           []Aabb        `json:"solidColliders"`
	Planes                   []PlaneConfig `json:"planes"`
	PlayerColors             []string      `json:"playerColors"`
}

var (
	once sync.Once
	data GameData
	err  error
)

func Load() (GameData, error) {
	once.Do(func() {
		err = json.Unmarshal(gameDataJSON, &data)
	})
	return data, err
}

func (g GameData) PlaneByID(id string) PlaneConfig {
	for _, plane := range g.Planes {
		if plane.ID == id {
			return plane
		}
	}
	if len(g.Planes) > 0 {
		return g.Planes[0]
	}
	return PlaneConfig{
		ID: "sparrow", HP: 70, Damage: 8, FireRate: 8, BulletSpeed: 44,
		StallSpeed: 5.5, CruiseSpeed: 11, MaxSpeed: 15, ThrottleResponse: 0.55, Thrust: 8.5,
		PitchAccel: 7.5, PitchRate: 2.3, RollAccel: 12, RollRate: 4.2, YawAccel: 4.5, YawRate: 1.6, Inertia: 1.0,
	}
}
