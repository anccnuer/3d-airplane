package observability

import (
	"fmt"
	"sync/atomic"
)

var (
	Connections   atomic.Int64
	Disconnects   atomic.Int64
	RoomsCreated  atomic.Int64
	RoomsClosed   atomic.Int64
	Ticks         atomic.Int64
	SlowTicks     atomic.Int64
	SnapshotSends atomic.Int64
	SnapshotBytes atomic.Int64
	DroppedSends  atomic.Int64
)

func Text() string {
	return fmt.Sprintf(
		"# TYPE connections counter\nconnections %d\n"+
			"# TYPE disconnects counter\ndisconnects %d\n"+
			"# TYPE rooms_created counter\nrooms_created %d\n"+
			"# TYPE rooms_closed counter\nrooms_closed %d\n"+
			"# TYPE ticks counter\nticks %d\n"+
			"# TYPE slow_ticks counter\nslow_ticks %d\n"+
			"# TYPE snapshot_sends counter\nsnapshot_sends %d\n"+
			"# TYPE snapshot_bytes counter\nsnapshot_bytes %d\n"+
			"# TYPE dropped_sends counter\ndropped_sends %d\n",
		Connections.Load(), Disconnects.Load(), RoomsCreated.Load(), RoomsClosed.Load(),
		Ticks.Load(), SlowTicks.Load(), SnapshotSends.Load(), SnapshotBytes.Load(), DroppedSends.Load(),
	)
}
