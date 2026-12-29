// Stale reads for every R and W at once, for the two plots in the Dynamo note.
// The model is the one in dynsim.py (WARS delays from the PBS paper's fits,
// sloppy quorums, hinted handoff), written again so that the two check each
// other: compare_quorums.py does. N is 3.
//
//	go run quorums.go > quorums.json
package main

import (
	"encoding/json"
	"fmt"
	"math"
	"math/rand/v2"
	"os"
	"sort"
)

const (
	N      = 3
	Outage = 10000.0 // mean outage in ms, assumed
	Hint   = 1000.0  // mean time from recovery to handoff in ms, assumed
)

// A one-way delay: a Pareto body with weight p, an exponential tail otherwise.
type mix struct{ p, xm, alpha, lam float64 }

func (m mix) draw(r *rand.Rand) float64 {
	if r.Float64() < m.p {
		return m.xm * math.Pow(1-r.Float64(), -1/m.alpha)
	}
	return r.ExpFloat64() / m.lam
}

var (
	ssd  = mix{0.9122, 0.235, 10, 1.66}
	disk = mix{0.38, 1.05, 1.51, 0.183}
)

type curve struct {
	Disk  string    `json:"disk"`
	Down  float64   `json:"down"`
	R     int       `json:"R"`
	W     int       `json:"W"`
	Stale []float64 `json:"stale"`
	// 99.9th percentile of the write's and the read's latency, in ms.
	WriteP999 float64 `json:"writeP999,omitempty"`
	ReadP999  float64 `json:"readP999,omitempty"`
}

func p999(xs []float64) float64 {
	sort.Float64s(xs)
	return math.Round(xs[len(xs)*999/1000]*100) / 100
}

func simulate(name string, w1 mix, f float64, times []float64, trials int, seed uint64) []curve {
	r := rand.New(rand.NewPCG(seed, 2007))
	L := N
	if f > 0 {
		L = N + 8
	}
	kappa := 1 / (Outage * (1 - f))
	var stale, ok [N + 1][N + 1][]int
	var lat [N + 1][2][]float64
	for i := range stale {
		for j := range stale[i] {
			stale[i][j], ok[i][j] = make([]int, len(times)), make([]int, len(times))
		}
	}
	w, a, q, s := make([]float64, L), make([]float64, L), make([]float64, L), make([]float64, L)
	back, u := make([]float64, L), make([]float64, L)
	from, gone := make([]float64, L), make([]float64, L)
	order := make([]int, L)
	for trial := 0; trial < trials; trial++ {
		var acks []float64
		sub := N
		for i := 0; i < L; i++ {
			w[i], a[i], q[i], s[i] = w1.draw(r), ssd.draw(r), ssd.draw(r), ssd.draw(r)
			back[i], u[i] = 0, r.Float64()
			from[i], gone[i] = math.Inf(1), math.Inf(1)
			if f > 0 && r.Float64() < f {
				back[i] = r.ExpFloat64() * Outage
			}
			if back[i] == 0 && len(acks) < N {
				acks = append(acks, w[i]+a[i])
				from[i] = w[i]
			}
			order[i] = i
		}
		sort.Float64s(acks)
		// The k-th home node that is down gets its copy from the k-th substitute.
		for h := 0; h < N; h++ {
			if back[h] == 0 {
				continue
			}
			for sub < L && math.IsInf(from[sub], 1) {
				sub++
			}
			if sub == L {
				break
			}
			gone[sub] = math.Max(back[h], w[sub]) + r.ExpFloat64()*Hint
			from[h] = gone[sub]
			sub++
		}
		sort.Slice(order, func(x, y int) bool { return q[order[x]]+s[order[x]] < q[order[y]]+s[order[y]] })
		if f == 0 && trial < 2_000_000 {
			for k := 1; k <= N; k++ {
				lat[k][0] = append(lat[k][0], acks[k-1])
				lat[k][1] = append(lat[k][1], q[order[k-1]]+s[order[k-1]])
			}
		}
		for W := 1; W <= N && W <= len(acks); W++ {
			for k, t := range times {
				now := acks[W-1] + t
				var asked [16]bool
				got := 0
				for i := 0; i < L && got < N; i++ {
					down := back[i] > now
					if f > 0 && !down {
						down = u[i] < f*(1-math.Exp(-kappa*(now-back[i])))
					}
					if !down {
						asked[i] = true
						got++
					}
				}
				fresh, seen := false, 0
				for _, i := range order {
					if !asked[i] {
						continue
					}
					seen++
					if at := now + q[i]; from[i] <= at && at < gone[i] {
						fresh = true
					}
					ok[seen][W][k]++
					if !fresh {
						stale[seen][W][k]++
					}
				}
			}
		}
	}
	var out []curve
	for R := 1; R <= N; R++ {
		for W := 1; W <= N; W++ {
			c := curve{Disk: name, Down: f, R: R, W: W}
			for k := range times {
				p := float64(stale[R][W][k]) / float64(ok[R][W][k])
				c.Stale = append(c.Stale, math.Round(p*1e8)/1e8)
			}
			if f == 0 {
				c.WriteP999, c.ReadP999 = p999(append([]float64{}, lat[W][0]...)), p999(append([]float64{}, lat[R][1]...))
			}
			out = append(out, c)
		}
	}
	return out
}

func main() {
	short := []float64{0, 0.1, 0.2, 0.5, 1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100}
	long := []float64{0, 0.1, 1, 3, 10, 30, 100, 200, 500, 1000, 2000, 3000, 5000, 10000, 20000, 30000, 50000, 100000}
	const upTrials, downTrials = 4_000_000, 6_000_000
	res := map[string]any{"N": N, "outage_ms": Outage, "hint_ms": Hint, "trials": map[string]int{"up": upTrials, "down": downTrials},
		"times": map[string][]float64{"up": short, "down": long}}
	var up, down []curve
	up = append(up, simulate("disk", disk, 0, short, upTrials, 1)...)
	up = append(up, simulate("ssd", ssd, 0, short, upTrials, 2)...)
	for i, f := range []float64{0.01, 0.05, 0.1} {
		down = append(down, simulate("disk", disk, f, long, downTrials, uint64(3+i))...)
		fmt.Fprintln(os.Stderr, "done", f)
	}
	res["up"], res["down"] = up, down
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", " ")
	enc.Encode(res)
}
