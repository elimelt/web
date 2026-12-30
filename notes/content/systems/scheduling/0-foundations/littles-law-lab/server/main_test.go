package main

import (
	"math"
	"math/rand/v2"
	"testing"
	"time"
)

// Random visits enter and leave one counter. Once everybody has left, the area
// that was added up by moments must be the time that was added up by visits.
func TestCounterAddsTheSameAreaBothWays(t *testing.T) {
	var c counter
	c.last = now()
	rng := rand.New(rand.NewPCG(1, 2))
	var inside []int64
	for step := 0; step < 3000; step++ {
		if len(inside) > 0 && rng.IntN(2) == 0 {
			i := rng.IntN(len(inside)) // any order of leaving will do
			c.leave(inside[i], 0)
			inside = append(inside[:i], inside[i+1:]...)
		} else {
			inside = append(inside, c.enter())
		}
		if step%50 == 0 {
			time.Sleep(time.Duration(rng.IntN(300)) * time.Microsecond)
		}
	}
	for _, e := range inside {
		c.leave(e, 0)
	}
	if c.n != 0 || c.arrivals != c.completes || c.area == 0 {
		t.Fatalf("n %d, arrivals %d, completions %d, area %g", c.n, c.arrivals, c.completes, c.area)
	}
	if d := math.Abs(c.area - c.resid); d > 1e-9*c.area {
		t.Fatalf("by moments %g, by visits %g", c.area, c.resid)
	}
}

// While somebody is still inside, the visits lag behind by exactly their time so far.
func TestUnfinishedVisitsAreOnlyInTheArea(t *testing.T) {
	var c counter
	c.last = now()
	a, b := c.enter(), c.enter()
	time.Sleep(time.Millisecond)
	c.leave(a, 0)
	s := c.snapshot()
	if open := s["t_ns"] - float64(b); math.Abs(s["area"]-s["resid_ns"]-open) > 1 {
		t.Fatalf("area %g, visits %g, open %g", s["area"], s["resid_ns"], open)
	}
}
