package sim

import (
	"math"

	"classroom-arena/server/internal/config"
)

type Vec3 = [3]float64
type Aabb = config.Aabb

func Add(a, b Vec3) Vec3 {
	return Vec3{a[0] + b[0], a[1] + b[1], a[2] + b[2]}
}

func Sub(a, b Vec3) Vec3 {
	return Vec3{a[0] - b[0], a[1] - b[1], a[2] - b[2]}
}

func Scale(a Vec3, s float64) Vec3 {
	return Vec3{a[0] * s, a[1] * s, a[2] * s}
}

func Length(a Vec3) float64 {
	return math.Sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2])
}

func Normalize(a Vec3) Vec3 {
	length := Length(a)
	if length < 1e-9 {
		return Vec3{}
	}
	return Scale(a, 1/length)
}

func Dot(a, b Vec3) float64 {
	return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
}

func Clamp(value, min, max float64) float64 {
	return math.Min(max, math.Max(min, value))
}

func WrapAngle(angle float64) float64 {
	const twoPi = 2 * math.Pi
	return math.Mod(angle+math.Pi+twoPi, twoPi) - math.Pi
}

func Lerp(a, b, t float64) float64 {
	return a + (b-a)*t
}

func ForwardFromRotation(rotation Vec3) Vec3 {
	horizontal := math.Cos(rotation[1])
	return Vec3{
		math.Sin(rotation[0]) * horizontal,
		math.Sin(rotation[1]),
		math.Cos(rotation[0]) * horizontal,
	}
}

func PointInsideAabb(point Vec3, box Aabb, padding float64) bool {
	return point[0] >= box.Min[0]-padding && point[0] <= box.Max[0]+padding &&
		point[1] >= box.Min[1]-padding && point[1] <= box.Max[1]+padding &&
		point[2] >= box.Min[2]-padding && point[2] <= box.Max[2]+padding
}

func SegmentHitsAabb(from, to Vec3, box Aabb, padding float64) bool {
	dir := Sub(to, from)
	length := Length(dir)
	if length < 1e-6 {
		return PointInsideAabb(from, box, padding)
	}
	steps := int(math.Ceil(length / math.Max(0.15, padding)))
	if steps > 64 {
		steps = 64
	}
	for i := 0; i <= steps; i++ {
		t := float64(i) / float64(steps)
		p := Add(from, Scale(dir, t))
		if PointInsideAabb(p, box, padding) {
			return true
		}
	}
	return false
}

// DistancePointToSegment 计算点 p 到线段 from→to 的最近距离（点距，用于子弹命中判定）。
func DistancePointToSegment(p, from, to Vec3) float64 {
	dir := Sub(to, from)
	lenSq := Dot(dir, dir)
	if lenSq < 1e-12 {
		return Length(Sub(p, from))
	}
	t := Clamp(Dot(Sub(p, from), dir)/lenSq, 0, 1)
	closest := Add(from, Scale(dir, t))
	return Length(Sub(p, closest))
}
