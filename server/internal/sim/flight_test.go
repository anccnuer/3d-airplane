package sim

import (
	"math"
	"testing"

	"classroom-arena/server/internal/config"
)

func loadData(t *testing.T) config.GameData {
	t.Helper()
	data, err := config.Load()
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	return data
}

func TestForwardFromRotation(t *testing.T) {
	forward := ForwardFromRotation(Vec3{math.Pi / 2, 0, 0})
	if math.Abs(forward[0]-1) > 1e-9 || math.Abs(forward[2]) > 1e-9 {
		t.Fatalf("unexpected forward: %v", forward)
	}
	forward = ForwardFromRotation(Vec3{0, math.Pi / 4, 0})
	if math.Abs(forward[1]-math.Sqrt2/2) > 1e-9 {
		t.Fatalf("unexpected pitch forward: %v", forward)
	}
}

func TestParkedTakeoffAndAdvance(t *testing.T) {
	data := loadData(t)
	plane := data.PlaneByID(data.Planes[0].ID)
	body := FlightBody{Position: data.SpawnPoints[0], Rotation: data.SpawnRotation, Parked: true}
	AdvanceFlight(&body, InputCommand{}, plane, 1.0/60)
	if !body.Parked || body.Speed != 0 {
		t.Fatalf("should remain parked without throttle")
	}
	AdvanceFlight(&body, InputCommand{Throttle: 1}, plane, 1.0/60)
	if body.Parked || body.Speed < plane.MinSpeed {
		t.Fatalf("should take off with throttle: %+v", body)
	}
	start := body.Position
	AdvanceFlight(&body, InputCommand{Throttle: 1}, plane, 0.1)
	if Length(Sub(body.Position, start)) < 0.1 {
		t.Fatalf("should advance forward")
	}
}

func TestClampToWorld(t *testing.T) {
	data := loadData(t)
	result := ClampToWorld(Vec3{9999, -5, -9999}, data.PlayerRadius, data)
	if result.Position[0] > data.Campus.Width/2 || result.Position[1] < data.MinFlightHeight ||
		result.Position[2] < -data.Campus.Depth/2 || !result.Hit {
		t.Fatalf("clamp failed: %+v", result)
	}
}

func TestResolveSphereAabb(t *testing.T) {
	box := Aabb{Min: Vec3{-1, 0, -1}, Max: Vec3{1, 2, 1}}
	result := ResolveSphereAabb(Vec3{1.2, 1, 0}, 0.5, box)
	if !result.Hit || math.Abs(result.Position[0]-1.5) > 1e-9 {
		t.Fatalf("unexpected push-out: %+v", result)
	}
	miss := ResolveSphereAabb(Vec3{5, 1, 0}, 0.5, box)
	if miss.Hit {
		t.Fatalf("should not hit")
	}
}

func TestWindowPassageAndBuildingCollision(t *testing.T) {
	data := loadData(t)
	index := NewSpatialIndex(data.SolidColliders)
	win := data.WindowOpening
	center := Vec3{win.X, win.Y, win.Z}
	// 教学西南立面二楼原窗：中心通过时不与任何碰撞体相交
	for _, box := range index.Query(center, data.PlayerRadius+1) {
		if ResolveSphereAabb(center, data.PlayerRadius, box).Hit {
			t.Fatalf("window blocked by collider %+v", box)
		}
	}
	// 窗台以下应被阻挡
	sill := Vec3{win.X, 1.0, win.Z}
	blocked := false
	for _, box := range index.Query(sill, data.PlayerRadius+1) {
		if ResolveSphereAabb(sill, data.PlayerRadius, box).Hit {
			blocked = true
			break
		}
	}
	if !blocked {
		t.Fatal("window sill should block flight")
	}
}

func TestAllSpawnsFlyStraightThroughExitWindow(t *testing.T) {
	data := loadData(t)
	index := NewSpatialIndex(data.SolidColliders)
	plane := data.PlaneByID(data.Planes[0].ID)
	if len(data.SpawnRotations) != len(data.SpawnPoints) {
		t.Fatalf("spawn rotations %d != spawn points %d", len(data.SpawnRotations), len(data.SpawnPoints))
	}
	for i, spawn := range data.SpawnPoints {
		body := FlightBody{Position: spawn, Rotation: data.SpawnRotations[i], Speed: plane.MinSpeed}
		// 只给油门、不改朝向，模拟按住 W 起飞
		for step := 0; step < 240; step++ {
			AdvanceFlight(&body, InputCommand{Throttle: 1}, plane, 1.0/60)
			body.Position = ClampToWorld(body.Position, data.PlayerRadius, data).Position
			if ResolveDeskCollisions(&body, data.PlayerRadius, data, index) {
				t.Fatalf("spawn %d hit a collider at step %d: %+v", i, step, body.Position)
			}
			if body.Position[2] > data.WindowOpening.ZMax+1.0 {
				break
			}
		}
		if body.Position[2] <= data.WindowOpening.ZMax+1.0 {
			t.Fatalf("spawn %d failed to exit through the window: %+v", i, body.Position)
		}
	}
}

func TestDeskCollidersMatchSecondFloor(t *testing.T) {
	data := loadData(t)
	for i, desk := range data.DeskColliders {
		if desk.Min[1] < 4.0 || desk.Max[1] > 4.0+data.World.Height {
			t.Fatalf("desk %d is not at second-floor height: %+v", i, desk)
		}
	}
}
