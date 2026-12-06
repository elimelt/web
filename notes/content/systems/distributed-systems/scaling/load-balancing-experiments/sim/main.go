// lbsim: simulations for the load-balancing note.
//
//	lbsim bins   > bins.json    balls into bins: one random choice, d choices, always-go-left
//	lbsim stale  > stale.json   supermarket model with a periodically refreshed load board
//	lbsim one d rho T jobs seed one supermarket run at n = 100, as JSON
//	lbsim polled > polled.json  the loopback polled-load settings in model units:
//	                            8 servers, load 0.8, T = 0.9, 4.4, 22 service times
//	lbsim dispatch exp_extra_ms bimodal_extra_ms > dispatch.json
//	                            the loopback testbed's model: 8 FCFS servers, Poisson
//	                            arrivals at 1,400/s, service as requested plus extra_ms
//	                            (the measured sleep overshoot), four dispatch policies
//
// bins and stale are checked against closed forms by ../check.py; dispatch and
// polled are compared with the loopback measurements in ../lbbench.
package main

import (
	"container/heap"
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"os"
	"sort"
)

// ---------- balls into bins ----------

// place m balls into n bins; each ball samples d bins uniformly (with
// replacement) and joins the least loaded, ties uniformly at random. With
// left=true (Vöcking), bins are split into d groups, ball samples one bin per
// group and ties go to the leftmost group. Returns the load vector.
func place(rng *rand.Rand, n, m, d int, left bool) []int32 {
	load := make([]int32, n)
	g := n / d
	for b := 0; b < m; b++ {
		if d == 1 {
			load[rng.Intn(n)]++
			continue
		}
		best, cnt := -1, 0
		for j := 0; j < d; j++ {
			var c int
			if left {
				c = j*g + rng.Intn(g)
			} else {
				c = rng.Intn(n)
			}
			switch {
			case best < 0 || load[c] < load[best]:
				best, cnt = c, 1
			case load[c] == load[best] && !left:
				cnt++
				if rng.Intn(cnt) == 0 {
					best = c
				}
			}
		}
		load[best]++
	}
	return load
}

func maxOf(xs []int32) int32 {
	var m int32
	for _, x := range xs {
		if x > m {
			m = x
		}
	}
	return m
}

type binsRow struct {
	N, M, D  int
	Left     bool
	Trials   int
	MaxLoads []int32   // one per trial
	Profile  []float64 // mean fraction of bins with load >= i, i = 0..
	MeanMax  float64
}

func runBins(rng *rand.Rand, n, m, d, trials int, left bool) binsRow {
	r := binsRow{N: n, M: m, D: d, Left: left, Trials: trials}
	prof := make([]float64, 64)
	for t := 0; t < trials; t++ {
		load := place(rng, n, m, d, left)
		mx := maxOf(load)
		r.MaxLoads = append(r.MaxLoads, mx)
		r.MeanMax += float64(mx) / float64(trials)
		hist := make([]int, mx+2)
		for _, x := range load {
			hist[x]++
		}
		// fraction with load >= i
		acc := 0
		for i := int(mx); i >= 0; i-- {
			acc += hist[i]
			if i < len(prof) {
				prof[i] += float64(acc) / float64(n) / float64(trials)
			}
		}
	}
	k := len(prof)
	for k > 0 && prof[k-1] == 0 {
		k--
	}
	r.Profile = prof[:k]
	return r
}

func bins() {
	rng := rand.New(rand.NewSource(20261130))
	var rows []binsRow
	trials := map[int]int{1000: 400, 10000: 200, 100000: 60, 1000000: 20}
	for _, n := range []int{1000, 10000, 100000, 1000000} {
		for _, d := range []int{1, 2, 3, 4} {
			rows = append(rows, runBins(rng, n, n, d, trials[n], false))
		}
		rows = append(rows, runBins(rng, n, n, 2, trials[n], true))
	}
	// heavily loaded: n = 1000 bins, m up to 1000n balls
	for _, k := range []int{1, 10, 100, 1000} {
		for _, d := range []int{1, 2} {
			tr := 40
			if k == 1000 {
				tr = 10
			}
			rows = append(rows, runBins(rng, 1000, 1000*k, d, tr, false))
		}
	}
	json.NewEncoder(os.Stdout).Encode(rows)
}

// ---------- supermarket model with stale information ----------

// n FCFS servers with exp(1) service; Poisson arrivals at total rate rho*n.
// Every T time units a board records every server's queue length (jobs in
// system). Each arrival samples d servers (d = n means all of them: join the
// shortest queue) and joins the one with the smallest board value, ties
// uniformly at random. T = 0 means the board is always current.

type ev struct {
	t      float64
	server int // -1: arrival
}
type evq []ev

func (q evq) Len() int            { return len(q) }
func (q evq) Less(i, j int) bool  { return q[i].t < q[j].t }
func (q evq) Swap(i, j int)       { q[i], q[j] = q[j], q[i] }
func (q *evq) Push(x interface{}) { *q = append(*q, x.(ev)) }
func (q *evq) Pop() interface{}   { o := *q; x := o[len(o)-1]; *q = o[:len(o)-1]; return x }

type staleRow struct {
	N, D         int
	Rho, T       float64
	Seed         int64
	Jobs         int
	MeanResponse float64
	P99Response  float64
	MeanMaxQueue float64 // time-average of the longest queue, sampled at arrivals
}

func supermarket(n, d int, rho, T float64, jobs, warm int, seed int64) staleRow {
	return supermarketN(n, d, rho, T, jobs, warm, seed)
}

func supermarketN(n, d int, rho, T float64, jobs, warm int, seed int64) staleRow {
	rng := rand.New(rand.NewSource(seed))
	q := make([]int, n)
	board := make([]int, n)
	fifo := make([][]float64, n) // arrival times of jobs at each server
	var events evq
	heap.Push(&events, ev{rng.ExpFloat64() / (rho * float64(n)), -1})
	nextBoard := T
	var resp []float64
	arrivals := 0
	sumMax := 0.0
	cand := make([]int, 0, n)
	for len(resp) < jobs {
		e := heap.Pop(&events).(ev)
		if T > 0 {
			for nextBoard <= e.t {
				copy(board, q)
				nextBoard += T
			}
		}
		if e.server >= 0 { // departure
			s := e.server
			a := fifo[s][0]
			fifo[s] = fifo[s][1:]
			q[s]--
			if q[s] > 0 {
				heap.Push(&events, ev{e.t + rng.ExpFloat64(), s})
			}
			// count completions of jobs that arrived after warm-up
			if a >= 0 {
				resp = append(resp, e.t-a)
			}
			continue
		}
		// arrival
		arrivals++
		view := board
		if T == 0 {
			view = q
		}
		cand = cand[:0]
		if d >= n {
			for i := 0; i < n; i++ {
				cand = append(cand, i)
			}
		} else {
			for j := 0; j < d; j++ {
				cand = append(cand, rng.Intn(n))
			}
		}
		best, cnt := -1, 0
		for _, c := range cand {
			if best < 0 || view[c] < view[best] {
				best, cnt = c, 1
			} else if view[c] == view[best] {
				cnt++
				if rng.Intn(cnt) == 0 {
					best = c
				}
			}
		}
		stamp := e.t
		if arrivals <= warm {
			stamp = -1 // warm-up job: not counted
		} else {
			m := 0
			for _, x := range q {
				if x > m {
					m = x
				}
			}
			sumMax += float64(m)
		}
		fifo[best] = append(fifo[best], stamp)
		q[best]++
		if q[best] == 1 {
			heap.Push(&events, ev{e.t + rng.ExpFloat64(), best})
		}
		heap.Push(&events, ev{e.t + rng.ExpFloat64()/(rho*float64(n)), -1})
	}
	sort.Float64s(resp)
	r := staleRow{N: n, D: d, Rho: rho, T: T, Seed: seed, Jobs: len(resp)}
	for _, x := range resp {
		r.MeanResponse += x / float64(len(resp))
	}
	r.P99Response = resp[int(math.Ceil(0.99*float64(len(resp))))-1]
	r.MeanMaxQueue = sumMax / float64(arrivals-warm)
	return r
}

func stale() {
	var rows []staleRow
	for _, rho := range []float64{0.5, 0.9} {
		for _, T := range []float64{0, 0.5, 1, 2, 5, 10, 20} {
			for _, d := range []int{1, 2, 3, 100} {
				for seed := int64(1); seed <= 5; seed++ {
					rows = append(rows, supermarket(100, d, rho, T, 400000, 40000, seed))
				}
			}
		}
		fmt.Fprintln(os.Stderr, "done rho", rho)
	}
	json.NewEncoder(os.Stdout).Encode(rows)
}

// ---------- model of the loopback testbed ----------

type dispRow struct {
	Policy, Dist              string
	Seed                      int64
	Rho, MeanMs, P50Ms, P99Ms float64
}

func dispatch(policy, dist string, extraMs float64, seed int64, jobs int) dispRow {
	const n = 8
	const rate = 1400.0 / 1000 // per ms
	rng := rand.New(rand.NewSource(seed))
	type job struct{ arr, size float64 }
	queue := make([][]job, n)
	finish := make([]float64, n)
	for i := range finish {
		finish[i] = math.Inf(1)
	}
	t := 0.0
	nextArr := rng.ExpFloat64() / rate
	var resp []float64
	sumSize := 0.0
	rr := 0
	warm := jobs / 10
	arrivals := 0
	for len(resp) < jobs {
		s, ft := -1, math.Inf(1)
		for i := 0; i < n; i++ {
			if finish[i] < ft {
				s, ft = i, finish[i]
			}
		}
		if ft < nextArr {
			t = ft
			j := queue[s][0]
			queue[s] = queue[s][1:]
			if j.arr >= 0 {
				resp = append(resp, t-j.arr)
			}
			if len(queue[s]) > 0 {
				finish[s] = t + queue[s][0].size
			} else {
				finish[s] = math.Inf(1)
			}
			continue
		}
		t = nextArr
		nextArr = t + rng.ExpFloat64()/rate
		var size float64
		if dist == "exp" {
			size = rng.ExpFloat64() * 4
		} else if rng.Float64() < 0.01 {
			size = 200
		} else {
			size = 2
		}
		size += extraMs
		arrivals++
		sumSize += size
		var b int
		switch policy {
		case "random":
			b = rng.Intn(n)
		case "rr":
			b = rr % n
			rr++
		case "leastconn":
			best, cnt := -1, 0
			for i := 0; i < n; i++ {
				if best < 0 || len(queue[i]) < len(queue[best]) {
					best, cnt = i, 1
				} else if len(queue[i]) == len(queue[best]) {
					cnt++
					if rng.Intn(cnt) == 0 {
						best = i
					}
				}
			}
			b = best
		case "p2c":
			a := rng.Intn(n)
			c := rng.Intn(n - 1)
			if c >= a {
				c++
			}
			b = a
			if len(queue[c]) < len(queue[a]) || (len(queue[c]) == len(queue[a]) && rng.Intn(2) == 0) {
				b = c
			}
		}
		arr := t
		if arrivals <= warm {
			arr = -1
		}
		queue[b] = append(queue[b], job{arr, size})
		if len(queue[b]) == 1 {
			finish[b] = t + size
		}
	}
	sort.Float64s(resp)
	r := dispRow{Policy: policy, Dist: dist, Seed: seed}
	for _, x := range resp {
		r.MeanMs += x / float64(len(resp))
	}
	r.P50Ms = resp[len(resp)/2-1]
	r.P99Ms = resp[int(math.Ceil(0.99*float64(len(resp))))-1]
	r.Rho = rate * sumSize / float64(arrivals) / n
	return r
}

func main() {
	switch os.Args[1] {
	case "bins":
		bins()
	case "stale":
		stale()
	case "dispatch":
		extra := map[string]float64{}
		var e1, e2 float64
		fmt.Sscan(os.Args[2], &e1)
		fmt.Sscan(os.Args[3], &e2)
		extra["exp"], extra["bimodal"] = e1, e2
		var rows []dispRow
		for _, dist := range []string{"exp", "bimodal"} {
			for _, pol := range []string{"random", "rr", "leastconn", "p2c"} {
				for seed := int64(1); seed <= 5; seed++ {
					rows = append(rows, dispatch(pol, dist, extra[dist], seed, 1000000))
				}
			}
		}
		json.NewEncoder(os.Stdout).Encode(rows)
	case "polled": // the loopback polled-load runs in model units: 8 servers, load 0.8
		var rows []staleRow
		for _, T := range []float64{0.9, 4.4, 22} {
			for _, d := range []int{1, 2, 8} {
				for seed := int64(1); seed <= 3; seed++ {
					rows = append(rows, supermarketN(8, d, 0.8, T, 200000, 20000, seed))
				}
			}
		}
		json.NewEncoder(os.Stdout).Encode(rows)
	case "one": // lbsim one d rho T jobs seed
		var d, jobs int
		var rho, T float64
		var seed int64
		fmt.Sscan(os.Args[2], &d)
		fmt.Sscan(os.Args[3], &rho)
		fmt.Sscan(os.Args[4], &T)
		fmt.Sscan(os.Args[5], &jobs)
		fmt.Sscan(os.Args[6], &seed)
		json.NewEncoder(os.Stdout).Encode(supermarket(100, d, rho, T, jobs, jobs/10, seed))
	}
}
