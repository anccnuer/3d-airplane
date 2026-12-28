package sim

type PRNG struct {
	state uint64
}

func NewPRNG(seed uint64) *PRNG {
	if seed == 0 {
		seed = 0x9e3779b97f4a7c15
	}
	return &PRNG{state: seed}
}

func (r *PRNG) Next() uint64 {
	x := r.state
	x ^= x << 13
	x ^= x >> 7
	x ^= x << 17
	r.state = x
	return x
}

func (r *PRNG) Float64() float64 {
	return float64(r.Next()&0xffffffff) / 0x100000000
}
