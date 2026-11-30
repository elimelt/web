// Command server is a two-stage request server used to check Little's law and
// the bottleneck laws on a real system. Each request passes through
//
//	cpu: one worker goroutine that performs SHA-256 rounds (FIFO queue)
//	io:  a pool of -io-workers goroutines that each sleep (FIFO queue)
//
// The CPU stage's work (SHA-256 rounds) and the io stage's sleep are drawn
// from exponential distributions with means -cpu-rounds and -io-ms.
// Requests arrive on a TCP connection as 8-byte ids and are answered with the
// same 8 bytes. The server keeps cumulative counters (arrivals, completions,
// busy time, and the exact time integral of the number present) for the whole
// system and for each stage, and serves them as JSON on -stats, so a client
// can difference two snapshots to get operational quantities over a window.
package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/json"
	"flag"
	"io"
	"log"
	"math"
	"math/rand/v2"
	"net"
	"net/http"
	"runtime"
	"sync"
	"sync/atomic"
	"time"
)

var start = time.Now()

func now() int64 { return int64(time.Since(start)) }

// counter tracks one subsystem: how many requests are in it, and the exact
// integral over time of that number (request-nanoseconds).
type counter struct {
	mu        sync.Mutex
	n         int64
	last      int64
	area      float64 // integral of n dt, in request*ns
	arrivals  int64
	completes int64
	resid     float64 // summed residence time of completed requests, ns
	busy      float64 // summed service time of completed requests, ns
}

func (c *counter) advance(t int64) {
	c.area += float64(c.n) * float64(t-c.last)
	c.last = t
}

func (c *counter) enter() int64 {
	t := now()
	c.mu.Lock()
	c.advance(t)
	c.n++
	c.arrivals++
	c.mu.Unlock()
	return t
}

func (c *counter) leave(entered int64, service float64) {
	t := now()
	c.mu.Lock()
	c.advance(t)
	c.n--
	c.completes++
	c.resid += float64(t - entered)
	c.busy += service
	c.mu.Unlock()
}

func (c *counter) snapshot() map[string]float64 {
	t := now()
	c.mu.Lock()
	defer c.mu.Unlock()
	c.advance(t)
	return map[string]float64{
		"t_ns": float64(t), "n": float64(c.n), "area": c.area, "arrivals": float64(c.arrivals),
		"completions": float64(c.completes), "resid_ns": c.resid, "busy_ns": c.busy,
	}
}

var sink atomic.Uint32

// yieldEvery is how many SHA-256 rounds burn performs between calls to
// runtime.Gosched (about 37 us here). The server runs with GOMAXPROCS=1, so
// without these yields an io worker whose sleep has ended cannot resume until
// the CPU worker finishes its current request, which makes the io stage's
// service time grow with the CPU stage's utilization. -yield=0 disables them.
var yieldEvery = 500

// burn performs n SHA-256 rounds over a 32-byte block.
func burn(n int) {
	var b [32]byte
	for i := 0; i < n; i++ {
		b = sha256.Sum256(b[:])
		if yieldEvery > 0 && i%yieldEvery == yieldEvery-1 {
			runtime.Gosched()
		}
	}
	sink.Add(uint32(b[0]))
}

// calibrate measures SHA-256 rounds per nanosecond, reported in /stats only.
func calibrate() float64 {
	burn(200000)
	t := time.Now()
	burn(400000)
	return 400000 / float64(time.Since(t))
}

type job struct {
	id        [8]byte
	cpuRounds float64
	ioNs      float64
	entered   int64
	stageIn   int64
	reply     func([8]byte)
}

func main() {
	addr := flag.String("addr", "127.0.0.1:9100", "request listener")
	statsAddr := flag.String("stats", "127.0.0.1:9101", "stats listener")
	cpuRounds := flag.Float64("cpu-rounds", 27400, "mean SHA-256 rounds per request in the CPU stage (about 2 ms here)")
	ioMs := flag.Float64("io-ms", 5, "mean sleep service time, ms")
	ioWorkers := flag.Int("io-workers", 2, "workers in the io stage")
	seed := flag.Uint64("seed", 1, "seed for service times")
	flag.IntVar(&yieldEvery, "yield", 500, "SHA-256 rounds between yields; 0 never yields")
	flag.Parse()

	rate := calibrate()
	rng := rand.New(rand.NewPCG(*seed, 7))
	var rngMu sync.Mutex
	exp := func(mean float64) float64 {
		rngMu.Lock()
		defer rngMu.Unlock()
		return rng.ExpFloat64() * mean
	}

	var sys, cpu, ioc counter
	cpuQ := make(chan *job, 1<<16)
	ioQ := make(chan *job, 1<<16)

	go func() { // the single CPU worker
		for j := range cpuQ {
			t0 := time.Now()
			burn(int(math.Round(j.cpuRounds)))
			cpu.leave(j.stageIn, float64(time.Since(t0)))
			j.stageIn = ioc.enter()
			ioQ <- j
		}
	}()
	for w := 0; w < *ioWorkers; w++ {
		go func() {
			for j := range ioQ {
				t0 := time.Now()
				time.Sleep(time.Duration(j.ioNs))
				ioc.leave(j.stageIn, float64(time.Since(t0)))
				j.reply(j.id)
				sys.leave(j.entered, 0)
			}
		}()
	}

	http.HandleFunc("/stats", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{
			"system": sys.snapshot(), "cpu": cpu.snapshot(), "io": ioc.snapshot(),
			"config": map[string]float64{"cpu_rounds": *cpuRounds, "io_ms": *ioMs, "io_workers": float64(*ioWorkers), "sha_rounds_per_us": rate * 1000, "yield_every": float64(yieldEvery)},
		})
	})
	go func() { log.Fatal(http.ListenAndServe(*statsAddr, nil)) }()

	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	for {
		c, err := ln.Accept()
		if err != nil {
			log.Fatal(err)
		}
		c.(*net.TCPConn).SetNoDelay(true)
		go serve(c, &sys, &cpu, cpuQ, exp, *cpuRounds, *ioMs*1e6)
	}
}

func serve(c net.Conn, sys, cpu *counter, cpuQ chan *job, exp func(float64) float64, cpuRounds, ioNs float64) {
	defer c.Close()
	var wmu sync.Mutex
	w := bufio.NewWriter(c)
	reply := func(id [8]byte) {
		wmu.Lock()
		w.Write(id[:])
		w.Flush()
		wmu.Unlock()
	}
	r := bufio.NewReader(c)
	for {
		var id [8]byte
		if _, err := io.ReadFull(r, id[:]); err != nil {
			return
		}
		j := &job{id: id, cpuRounds: exp(cpuRounds), ioNs: exp(ioNs), reply: reply}
		j.entered = sys.enter()
		j.stageIn = cpu.enter()
		cpuQ <- j
	}
}
