// Breadth-first search of every setting of the figure, written apart from its
// TypeScript model.
//
//	go run . 3        every setting with proposals 1 to 3, all states counted
//	go run . 4 sym    proposals 1 to 4; states that differ only by renaming
//	                  acceptors or values are counted once
//
// One line per setting: wait value refuse report need, then the length of the
// shortest run that chooses two values (or "none") and the number of states
// seen up to there.
package main

import (
	"bufio"
	"fmt"
	"os"
)

const A = 3

var N int
var sym bool

// What an acceptor knows. acc: bit n-1 is set if it accepted proposal n.
// last: the proposal it accepted last. rep[n]: -1 not answered, 0 nothing to
// report, else the number of the proposal reported when it answered n.
type acceptor struct {
	acc  int
	last int
	rep  [5]int
}
type state struct {
	val [5]int // value of proposal n: 0 not issued, 1 x, 2 y
	a   [A]acceptor
}

type rules struct{ wait, value, refuse, report, need int }

var valueName = []string{"any", "some", "highest"}
var refuseName = []string{"nothing", "answered", "both"}
var reportName = []string{"highest", "last"}

func top(bits int) int {
	t := 0
	for n := 1; n <= N; n++ {
		if bits>>(n-1)&1 == 1 {
			t = n
		}
	}
	return t
}
func (p *acceptor) answered() int {
	t := 0
	for n := 1; n <= N; n++ {
		if p.rep[n] >= 0 {
			t = n
		}
	}
	return t
}

func pack(s *state, r rules) uint64 {
	var k uint64
	for n := 1; n <= N; n++ {
		k = k*3 + uint64(s.val[n])
	}
	for i := range s.a {
		p := &s.a[i]
		k = k<<uint(N) | uint64(p.acc)
		l := 0
		if r.report == 1 {
			l = p.last
		}
		k = k*uint64(N+1) + uint64(l)
		for n := 1; n <= N; n++ {
			k = k*uint64(N+2) + uint64(p.rep[n]+1)
		}
	}
	return k
}

func unpack(k uint64) state {
	var s state
	for i := A - 1; i >= 0; i-- {
		p := &s.a[i]
		for n := N; n >= 1; n-- {
			p.rep[n] = int(k%uint64(N+2)) - 1
			k /= uint64(N + 2)
		}
		p.last = int(k % uint64(N+1))
		k /= uint64(N + 1)
		p.acc = int(k & (1<<uint(N) - 1))
		k >>= uint(N)
	}
	for n := N; n >= 1; n-- {
		s.val[n] = int(k % 3)
		k /= 3
	}
	return s
}

var perms = [][3]int{{0, 1, 2}, {0, 2, 1}, {1, 0, 2}, {1, 2, 0}, {2, 0, 1}, {2, 1, 0}}

func key(s *state, r rules) uint64 {
	if !sym {
		return pack(s, r)
	}
	best := ^uint64(0)
	for swap := 0; swap < 2; swap++ {
		for _, q := range perms {
			var t state
			for n := 1; n <= N; n++ {
				t.val[n] = s.val[n]
				if swap == 1 && s.val[n] > 0 {
					t.val[n] = 3 - s.val[n]
				}
			}
			for i, j := range q {
				t.a[i] = s.a[j]
			}
			if k := pack(&t, r); k < best {
				best = k
			}
		}
	}
	return best
}

func bad(s *state, need int) bool {
	seen := 0
	for n := 1; n <= N; n++ {
		c := 0
		for i := range s.a {
			c += s.a[i].acc >> (n - 1) & 1
		}
		if c >= need {
			seen |= s.val[n]
		}
	}
	return seen == 3
}

// May proposal n carry v, going by the answers of some `wait` acceptors?
func mayIssue(s *state, r rules, n, v int) bool {
	for set := 0; set < 1<<A; set++ {
		size, ok, hi, some := 0, true, 0, false
		for i := range s.a {
			if set>>i&1 == 0 {
				continue
			}
			size++
			m := s.a[i].rep[n]
			if m < 0 {
				ok = false
				break
			}
			if m > hi {
				hi = m
			}
			if m > 0 && s.val[m] == v {
				some = true
			}
		}
		if !ok || size != r.wait {
			continue
		}
		if r.value == 0 || hi == 0 || r.value == 1 && some || r.value == 2 && s.val[hi] == v {
			return true
		}
	}
	return false
}

func next(s *state, r rules, emit func(*state)) {
	for i := range s.a {
		p := &s.a[i]
		high := p.answered()
		floor := high // what it refuses to go below
		if r.refuse == 2 && top(p.acc) > floor {
			floor = top(p.acc)
		}
		if r.wait > 0 {
			for n := floor + 1; n <= N; n++ {
				t := *s
				t.a[i].rep[n] = top(p.acc)
				if r.report == 1 {
					t.a[i].rep[n] = p.last
				}
				emit(&t)
			}
		}
		for n := 1; n <= N; n++ {
			if s.val[n] == 0 || p.acc>>(n-1)&1 == 1 {
				continue
			}
			if r.refuse > 0 && n < floor {
				continue
			}
			t := *s
			t.a[i].acc |= 1 << (n - 1)
			t.a[i].last = n
			emit(&t)
		}
	}
	for n := 1; n <= N; n++ {
		if s.val[n] != 0 {
			continue
		}
		for v := 1; v <= 2; v++ {
			if mayIssue(s, r, n, v) {
				t := *s
				t.val[n] = v
				emit(&t)
			}
		}
	}
}

func search(r rules) (int, int) {
	var s state
	for i := range s.a {
		for n := range s.a[i].rep {
			s.a[i].rep[n] = -1
		}
	}
	k := key(&s, r)
	seen := map[uint64]struct{}{k: {}}
	level := []uint64{k}
	for d := 0; len(level) > 0; d++ {
		for _, k := range level {
			t := unpack(k)
			if bad(&t, r.need) {
				return d, len(seen)
			}
		}
		var nx []uint64
		for _, k := range level {
			t := unpack(k)
			next(&t, r, func(u *state) {
				ku := key(u, r)
				if _, ok := seen[ku]; !ok {
					seen[ku] = struct{}{}
					nx = append(nx, ku)
				}
			})
		}
		level = nx
	}
	return -1, len(seen)
}

func main() {
	fmt.Sscan(os.Args[1], &N)
	sym = len(os.Args) > 2
	out := bufio.NewWriter(os.Stdout)
	defer out.Flush()
	for wait := 0; wait <= 3; wait++ {
		for value := 0; value < 3; value++ {
			for refuse := 0; refuse < 3; refuse++ {
				for report := 0; report < 2; report++ {
					for need := 1; need <= 3; need++ {
						if wait == 0 && (value != 0 || refuse != 0 || report != 0) {
							continue
						}
						// With four proposals: only what survived three, and not
						// "wait for one", whose states are too many to hold.
						if N == 4 && (wait == 1 || wait+need < 4 || value == 0 || refuse == 0) {
							continue
						}
						d, n := search(rules{wait, value, refuse, report, need})
						l := fmt.Sprint(d)
						if d < 0 {
							l = "none"
						}
						fmt.Fprintln(out, wait, valueName[value], refuseName[refuse], reportName[report], need, l, n)
						out.Flush()
					}
				}
			}
		}
	}
}
