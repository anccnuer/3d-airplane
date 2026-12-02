package simulation

import (
	"math"
	"testing"

	"classroom-arena/server/internal/config"
)

func TestBulletHitsSolidMatchesLinearScan(t *testing.T) {
	data, err := config.LoadGameData()
	if err != nil {
		t.Fatal(err)
	}
	boxes := append([]config.Aabb{}, data.DeskColliders...)
	boxes = append(boxes, data.SolidColliders...)
	for _, box := range boxes {
		position := config.Vec3{
			(box.Min[0] + box.Max[0]) / 2,
			(box.Min[1] + box.Max[1]) / 2,
			(box.Min[2] + box.Max[2]) / 2,
		}
		if !BulletHitsSolid(position, data) {
			t.Fatalf("indexed collision missed solid center %v", position)
		}
	}
	if BulletHitsSolid(config.Vec3{0, 8, 0}, data) {
		t.Fatal("unexpected collision in open classroom air")
	}
}

func TestWindowOpeningAllowsPassage(t *testing.T) {
	data, err := config.LoadGameData()
	if err != nil {
		t.Fatal(err)
	}

	// 东墙中部窗洞中心：应为空域，战机和子弹都能通过。
	opening := config.Vec3{27, 7.05, -3.9}
	body := FlightBody{Position: opening, Speed: 12}
	if ResolveSolidCollisions(&body, data) {
		t.Fatalf("window opening blocked the plane at %v", body.Position)
	}
	if BulletHitsSolid(opening, data) {
		t.Fatal("window opening blocked the bullet")
	}

	// 同一高度但远离窗洞的东墙应阻挡。
	wall := config.Vec3{27, 7.05, 6}
	body = FlightBody{Position: wall, Speed: 12}
	if !ResolveSolidCollisions(&body, data) {
		t.Fatal("east wall did not block the plane")
	}
	if !BulletHitsSolid(wall, data) {
		t.Fatal("east wall did not block the bullet")
	}
}

func TestClampToCampus(t *testing.T) {
	data, err := config.LoadGameData()
	if err != nil {
		t.Fatal(err)
	}

	result := ClampToWorld(config.Vec3{data.Campus.Width, data.Campus.Height, 0}, data)
	if !result.Hit {
		t.Fatal("expected campus boundary clamp")
	}
	wantX := data.Campus.Width/2 - data.PlayerRadius
	wantY := data.Campus.Height - data.PlayerRadius
	if math.Abs(result.Position[0]-wantX) > 1e-9 {
		t.Fatalf("clamped x = %v, want %v", result.Position[0], wantX)
	}
	if math.Abs(result.Position[1]-wantY) > 1e-9 {
		t.Fatalf("clamped y = %v, want %v", result.Position[1], wantY)
	}

	inside := ClampToWorld(config.Vec3{0, 30, 0}, data)
	if inside.Hit {
		t.Fatalf("unexpected clamp inside campus at %v", inside.Position)
	}
}
