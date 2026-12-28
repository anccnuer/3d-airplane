package sim

import "math"

const cellSize = 12.0

type SpatialIndex struct {
	cells map[[3]int][]int
	boxes []Aabb
}

func NewSpatialIndex(boxes []Aabb) *SpatialIndex {
	index := &SpatialIndex{cells: make(map[[3]int][]int), boxes: append([]Aabb(nil), boxes...)}
	for i, box := range index.boxes {
		minCell := [3]int{
			int(math.Floor(box.Min[0] / cellSize)),
			int(math.Floor(box.Min[1] / cellSize)),
			int(math.Floor(box.Min[2] / cellSize)),
		}
		maxCell := [3]int{
			int(math.Floor(box.Max[0] / cellSize)),
			int(math.Floor(box.Max[1] / cellSize)),
			int(math.Floor(box.Max[2] / cellSize)),
		}
		for x := minCell[0]; x <= maxCell[0]; x++ {
			for y := minCell[1]; y <= maxCell[1]; y++ {
				for z := minCell[2]; z <= maxCell[2]; z++ {
					key := [3]int{x, y, z}
					index.cells[key] = append(index.cells[key], i)
				}
			}
		}
	}
	return index
}

func (index *SpatialIndex) Query(point Vec3, radius float64) []Aabb {
	minCell := [3]int{
		int(math.Floor((point[0] - radius) / cellSize)),
		int(math.Floor((point[1] - radius) / cellSize)),
		int(math.Floor((point[2] - radius) / cellSize)),
	}
	maxCell := [3]int{
		int(math.Floor((point[0] + radius) / cellSize)),
		int(math.Floor((point[1] + radius) / cellSize)),
		int(math.Floor((point[2] + radius) / cellSize)),
	}
	seen := make(map[int]bool)
	result := make([]Aabb, 0, 16)
	for x := minCell[0]; x <= maxCell[0]; x++ {
		for y := minCell[1]; y <= maxCell[1]; y++ {
			for z := minCell[2]; z <= maxCell[2]; z++ {
				for _, id := range index.cells[[3]int{x, y, z}] {
					if seen[id] {
						continue
					}
					seen[id] = true
					result = append(result, index.boxes[id])
				}
			}
		}
	}
	return result
}

func (index *SpatialIndex) SegmentHitsSolid(from, to Vec3, radius float64) bool {
	for _, box := range index.Query(to, radius+2.0) {
		if SegmentHitsAabb(from, to, box, radius) {
			return true
		}
	}
	return false
}
