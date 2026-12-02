package simulation

import (
	"sync"

	"classroom-arena/server/internal/config"
)

const solidCellSize = 8.0

type cellKey struct {
	x int
	z int
}

// solidEntry 是空间索引中的一条碰撞体。课桌带有阻尼标记，
// 墙面、屋顶、建筑和围栏不会降低速度，保持“硬撞”手感。
type solidEntry struct {
	Box  config.Aabb
	Damp bool
}

type SolidIndex struct {
	cells map[cellKey][]solidEntry
}

var solidIndexes sync.Map

func GetSolidIndex(data *config.GameData) *SolidIndex {
	if value, ok := solidIndexes.Load(data); ok {
		return value.(*SolidIndex)
	}
	index := &SolidIndex{cells: make(map[cellKey][]solidEntry)}
	add := func(box config.Aabb, damp bool) {
		minCell := cellKey{x: int(box.Min[0] / solidCellSize), z: int(box.Min[2] / solidCellSize)}
		maxCell := cellKey{x: int(box.Max[0] / solidCellSize), z: int(box.Max[2] / solidCellSize)}
		for x := minCell.x; x <= maxCell.x; x++ {
			for z := minCell.z; z <= maxCell.z; z++ {
				key := cellKey{x: x, z: z}
				index.cells[key] = append(index.cells[key], solidEntry{Box: box, Damp: damp})
			}
		}
	}
	for _, desk := range data.DeskColliders {
		add(desk, true)
	}
	for _, solid := range data.SolidColliders {
		add(solid, false)
	}
	actual, _ := solidIndexes.LoadOrStore(data, index)
	return actual.(*SolidIndex)
}

func (index *SolidIndex) Query(position config.Vec3, radius float64) []solidEntry {
	minCell := cellKey{x: int((position[0] - radius) / solidCellSize), z: int((position[2] - radius) / solidCellSize)}
	maxCell := cellKey{x: int((position[0] + radius) / solidCellSize), z: int((position[2] + radius) / solidCellSize)}
	result := make([]solidEntry, 0, 8)
	for x := minCell.x; x <= maxCell.x; x++ {
		for z := minCell.z; z <= maxCell.z; z++ {
			result = append(result, index.cells[cellKey{x: x, z: z}]...)
		}
	}
	return result
}
