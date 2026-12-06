// lbbench: a real HTTP load balancer on loopback, for the load-balancing note.
//
//	lbbench backend                      serve one request at a time (FCFS), sleeping ?us= microseconds
//	lbbench balancer -backends a,b,... -policy P [-poll D]
//	lbbench loadgen -target URL -rate R -dur D -dist exp|bimodal -seed S
//
// Every listener binds 127.0.0.1:0 and prints "ADDR host:port" on stdout, so
// run.py can start several copies without choosing ports. See run.py.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"math"
	"math/rand"
	"net"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

func listen() net.Listener {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		panic(err)
	}
	fmt.Printf("ADDR %s\n", ln.Addr().String())
	os.Stdout.Sync()
	return ln
}

// ---------- backend: a single FCFS server ----------

func backend() {
	slot := make(chan struct{}, 1) // one request in service; Go queues blocked senders FIFO
	var inSystem atomic.Int64
	mux := http.NewServeMux()
	mux.HandleFunc("/work", func(w http.ResponseWriter, r *http.Request) {
		us, _ := strconv.Atoi(r.URL.Query().Get("us"))
		inSystem.Add(1)
		slot <- struct{}{}
		start := time.Now()
		time.Sleep(time.Duration(us) * time.Microsecond)
		served := time.Since(start)
		<-slot
		inSystem.Add(-1)
		w.Header().Set("X-Service-Us", strconv.FormatInt(served.Microseconds(), 10))
		io.WriteString(w, "ok")
	})
	mux.HandleFunc("/load", func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, strconv.FormatInt(inSystem.Load(), 10))
	})
	http.Serve(listen(), mux)
}

// ---------- balancer ----------

func newClient() *http.Client {
	return &http.Client{Transport: &http.Transport{
		MaxIdleConns: 4096, MaxIdleConnsPerHost: 4096, IdleConnTimeout: 90 * time.Second,
		DisableCompression: true,
	}}
}

func balancer(backends []string, policy string, poll time.Duration, seed int64) {
	n := len(backends)
	out := make([]atomic.Int64, n)   // requests this balancer has in flight at each backend (fresh)
	board := make([]atomic.Int64, n) // each backend's own count as of the last poll (stale)
	since := make([]atomic.Int64, n) // requests sent to each backend since the last poll
	var rr atomic.Uint64
	var mu sync.Mutex
	rng := rand.New(rand.NewSource(seed))
	intn := func(k int) int { mu.Lock(); defer mu.Unlock(); return rng.Intn(k) }
	client := newClient()

	if strings.HasSuffix(policy, "-polled") || strings.HasSuffix(policy, "-polled-local") {
		pollClient := newClient()
		go func() {
			for range time.Tick(poll) {
				var wg sync.WaitGroup
				for i := range backends {
					wg.Add(1)
					go func(i int) {
						defer wg.Done()
						resp, err := pollClient.Get("http://" + backends[i] + "/load")
						if err != nil {
							return
						}
						b, _ := io.ReadAll(resp.Body)
						resp.Body.Close()
						v, _ := strconv.ParseInt(string(b), 10, 64)
						board[i].Store(v)
						since[i].Store(0)
					}(i)
				}
				wg.Wait()
			}
		}()
	}
	// argmin over all backends of key(i), ties broken uniformly at random
	argmin := func(key func(int) int64) int {
		best, cnt := -1, 0
		var bv int64
		for i := 0; i < n; i++ {
			v := key(i)
			if best < 0 || v < bv {
				best, bv, cnt = i, v, 1
			} else if v == bv {
				cnt++
				if intn(cnt) == 0 {
					best = i
				}
			}
		}
		return best
	}
	two := func(key func(int) int64) int {
		a := intn(n)
		b := intn(n - 1)
		if b >= a {
			b++
		}
		ka, kb := key(a), key(b)
		if kb < ka || (kb == ka && intn(2) == 0) {
			return b
		}
		return a
	}
	fresh := func(i int) int64 { return out[i].Load() }
	stale := func(i int) int64 { return board[i].Load() }
	staleLocal := func(i int) int64 { return board[i].Load() + since[i].Load() }
	pick := func() int {
		switch policy {
		case "random":
			return intn(n)
		case "rr":
			return int(rr.Add(1)-1) % n
		case "leastconn":
			return argmin(fresh)
		case "p2c":
			return two(fresh)
		case "jsq-polled":
			return argmin(stale)
		case "p2c-polled":
			return two(stale)
		case "jsq-polled-local":
			return argmin(staleLocal)
		}
		panic("unknown policy " + policy)
	}
	handler := func(w http.ResponseWriter, r *http.Request) {
		i := pick()
		out[i].Add(1)
		since[i].Add(1)
		resp, err := client.Get("http://" + backends[i] + r.URL.RequestURI())
		out[i].Add(-1)
		if err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		w.Header().Set("X-Service-Us", resp.Header.Get("X-Service-Us"))
		w.Header().Set("X-Backend", strconv.Itoa(i))
		io.WriteString(w, "ok")
	}
	http.Serve(listen(), http.HandlerFunc(handler))
}

// ---------- open-loop load generator ----------

type result struct {
	Policy, Dist                        string
	Rate                                float64
	Seed                                int64
	N, Errors                           int
	MeanMs, P50Ms, P90Ms, P99Ms, P999Ms float64
	MaxMs                               float64
	ServiceMeanMs, ServiceAskedMeanMs   float64
	Rho                                 float64
	LagP99Ms                            float64
	PerBackend                          []int
}

func quant(xs []float64, q float64) float64 {
	if len(xs) == 0 {
		return math.NaN()
	}
	i := int(math.Ceil(q*float64(len(xs)))) - 1
	if i < 0 {
		i = 0
	}
	return xs[i]
}

func loadgen(target, dist, policy string, rate float64, dur, warmup time.Duration, seed int64, nback int) {
	rng := rand.New(rand.NewSource(seed))
	total := int(rate * (dur + warmup).Seconds())
	at := make([]time.Duration, total)
	size := make([]int, total) // microseconds
	t := 0.0
	for i := 0; i < total; i++ {
		t += rng.ExpFloat64() / rate
		at[i] = time.Duration(t * 1e9)
		switch dist {
		case "exp": // exponential, mean 4 ms
			size[i] = int(rng.ExpFloat64() * 4000)
		case "bimodal": // 99% take 2 ms, 1% take 200 ms: mean 3.98 ms, SCV 24.5
			if rng.Float64() < 0.01 {
				size[i] = 200000
			} else {
				size[i] = 2000
			}
		default:
			panic(dist)
		}
	}
	client := newClient()
	lat := make([]float64, total)
	svc := make([]float64, total)
	lag := make([]float64, total)
	backendOf := make([]int, total)
	errs := make([]bool, total)
	var wg sync.WaitGroup
	start := time.Now()
	for i := 0; i < total; i++ {
		if d := time.Until(start.Add(at[i])); d > 0 {
			time.Sleep(d)
		}
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			sched := start.Add(at[i])
			lag[i] = float64(time.Since(sched)) / 1e6
			resp, err := client.Get(fmt.Sprintf("%s/work?us=%d", target, size[i]))
			if err != nil {
				errs[i] = true
				return
			}
			io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			lat[i] = float64(time.Since(sched)) / 1e6 // from the scheduled send time: no coordinated omission
			s, _ := strconv.Atoi(resp.Header.Get("X-Service-Us"))
			svc[i] = float64(s) / 1e3
			backendOf[i], _ = strconv.Atoi(resp.Header.Get("X-Backend"))
		}(i)
	}
	wg.Wait()
	r := result{Policy: policy, Dist: dist, Rate: rate, Seed: seed, PerBackend: make([]int, nback)}
	var keep, lags []float64
	var sumL, sumS, sumAsk float64
	for i := 0; i < total; i++ {
		if at[i] < warmup {
			continue
		}
		if errs[i] {
			r.Errors++
			continue
		}
		keep = append(keep, lat[i])
		lags = append(lags, lag[i])
		sumL += lat[i]
		sumS += svc[i]
		sumAsk += float64(size[i]) / 1e3
		if backendOf[i] < nback {
			r.PerBackend[backendOf[i]]++
		}
	}
	sort.Float64s(keep)
	sort.Float64s(lags)
	r.N = len(keep)
	r.MeanMs = sumL / float64(r.N)
	r.P50Ms, r.P90Ms, r.P99Ms, r.P999Ms = quant(keep, .5), quant(keep, .9), quant(keep, .99), quant(keep, .999)
	r.MaxMs = keep[len(keep)-1]
	r.ServiceMeanMs = sumS / float64(r.N)
	r.ServiceAskedMeanMs = sumAsk / float64(r.N)
	r.Rho = rate * r.ServiceMeanMs / 1e3 / float64(nback)
	r.LagP99Ms = quant(lags, .99)
	json.NewEncoder(os.Stdout).Encode(r)
}

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: lbbench backend|balancer|loadgen [flags]")
		os.Exit(2)
	}
	fs := flag.NewFlagSet(os.Args[1], flag.ExitOnError)
	backends := fs.String("backends", "", "comma-separated backend addresses")
	policy := fs.String("policy", "random", "random|rr|leastconn|p2c|jsq-polled|p2c-polled|jsq-polled-local")
	poll := fs.Duration("poll", 10*time.Millisecond, "poll interval for *-polled policies")
	seed := fs.Int64("seed", 1, "random seed")
	target := fs.String("target", "", "balancer URL")
	rate := fs.Float64("rate", 1600, "requests per second (Poisson)")
	dur := fs.Duration("dur", 20*time.Second, "measured duration")
	warmup := fs.Duration("warmup", 3*time.Second, "discarded warmup")
	dist := fs.String("dist", "exp", "exp|bimodal")
	nback := fs.Int("nback", 8, "number of backends (for per-backend counts and rho)")
	fs.Parse(os.Args[2:])
	switch os.Args[1] {
	case "backend":
		backend()
	case "balancer":
		balancer(strings.Split(*backends, ","), *policy, *poll, *seed)
	case "loadgen":
		loadgen(*target, *dist, *policy, *rate, *dur, *warmup, *seed, *nback)
	}
}
