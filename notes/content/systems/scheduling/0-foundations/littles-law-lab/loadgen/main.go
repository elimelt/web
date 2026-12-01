// Command loadgen drives the two-stage server with an open or a closed
// workload and prints one JSON line of measurements for a window.
//
//	open:   Poisson arrivals at -rate per second, spread over 8 connections;
//	        sending never waits for responses.
//	closed: -n clients, each on its own connection, that loop forever:
//	        think for an exponential time with mean -think-ms, send one
//	        request, wait for its response.
//
// The client measures throughput, mean and percentile response time and the
// exact time average of its outstanding requests. It also snapshots the
// server's counters at the start and end of the window and reports the
// differences, so L, lambda and W are each measured directly rather than
// derived from one another.
package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"flag"
	"io"
	"log"
	"math/rand/v2"
	"net"
	"net/http"
	"os"
	"sort"
	"sync"
	"time"
)

var start = time.Now()

func now() int64 { return int64(time.Since(start)) }

type window struct {
	mu      sync.Mutex
	on      bool
	n       int64
	last    int64
	area    float64
	sent    int64
	done    int64
	rtts    []float64
	thinkNs float64
	thinks  int64
}

func (w *window) adv(t int64) {
	if w.on {
		w.area += float64(w.n) * float64(t-w.last)
	}
	w.last = t
}
func (w *window) send() {
	t := now()
	w.mu.Lock()
	w.adv(t)
	w.n++
	if w.on {
		w.sent++
	}
	w.mu.Unlock()
}
func (w *window) recv(rtt int64) {
	t := now()
	w.mu.Lock()
	w.adv(t)
	w.n--
	if w.on {
		w.done++
		w.rtts = append(w.rtts, float64(rtt))
	}
	w.mu.Unlock()
}
func (w *window) think(d time.Duration) {
	w.mu.Lock()
	if w.on {
		w.thinkNs += float64(d)
		w.thinks++
	}
	w.mu.Unlock()
}
func (w *window) set(on bool) int64 {
	t := now()
	w.mu.Lock()
	w.adv(t)
	w.on = on
	w.mu.Unlock()
	return t
}

func stats(addr string) map[string]map[string]float64 {
	resp, err := http.Get("http://" + addr + "/stats")
	if err != nil {
		log.Fatal(err)
	}
	defer resp.Body.Close()
	var m map[string]map[string]float64
	if err := json.NewDecoder(resp.Body).Decode(&m); err != nil {
		log.Fatal(err)
	}
	return m
}

func dial(addr string) net.Conn {
	c, err := net.Dial("tcp", addr)
	if err != nil {
		log.Fatal(err)
	}
	c.(*net.TCPConn).SetNoDelay(true)
	return c
}

func main() {
	addr := flag.String("addr", "127.0.0.1:9100", "server")
	statsAddr := flag.String("stats", "127.0.0.1:9101", "server stats")
	mode := flag.String("mode", "closed", "open or closed")
	rate := flag.Float64("rate", 100, "open: arrivals per second")
	nCli := flag.Int("n", 4, "closed: clients")
	thinkMs := flag.Float64("think-ms", 10, "closed: mean think time, ms")
	warm := flag.Duration("warmup", 2*time.Second, "warm-up before the window")
	dur := flag.Duration("duration", 6*time.Second, "measurement window")
	seed := flag.Uint64("seed", 1, "seed")
	flag.Parse()

	var w window
	stop := make(chan struct{})
	sendAt := make([]int64, 1<<24)

	if *mode == "open" {
		conns := make([]net.Conn, 8)
		writers := make([]*bufio.Writer, 8)
		for i := range conns {
			conns[i] = dial(*addr)
			writers[i] = bufio.NewWriter(conns[i])
			go func(c net.Conn) {
				r := bufio.NewReader(c)
				var b [8]byte
				for {
					if _, err := io.ReadFull(r, b[:]); err != nil {
						return
					}
					id := binary.LittleEndian.Uint64(b[:])
					w.recv(now() - sendAt[id])
				}
			}(conns[i])
		}
		go func() {
			rng := rand.New(rand.NewPCG(*seed, 11))
			next := now()
			var id uint64
			for {
				next += int64(rng.ExpFloat64() / *rate * 1e9)
				if d := next - now(); d > 0 {
					time.Sleep(time.Duration(d))
				}
				select {
				case <-stop:
					return
				default:
				}
				var b [8]byte
				binary.LittleEndian.PutUint64(b[:], id)
				sendAt[id] = now()
				w.send()
				k := id % 8
				writers[k].Write(b[:])
				writers[k].Flush()
				id++
			}
		}()
	} else {
		var idMu sync.Mutex
		var nextID uint64
		for i := 0; i < *nCli; i++ {
			go func(i int) {
				c := dial(*addr)
				r := bufio.NewReader(c)
				rng := rand.New(rand.NewPCG(*seed, uint64(100+i)))
				var b [8]byte
				for {
					d := time.Duration(rng.ExpFloat64() * *thinkMs * 1e6)
					t0 := time.Now()
					time.Sleep(d)
					w.think(time.Since(t0))
					select {
					case <-stop:
						return
					default:
					}
					idMu.Lock()
					id := nextID
					nextID++
					idMu.Unlock()
					binary.LittleEndian.PutUint64(b[:], id)
					s := now()
					w.send()
					c.Write(b[:])
					if _, err := io.ReadFull(r, b[:]); err != nil {
						return
					}
					w.recv(now() - s)
				}
			}(i)
		}
	}

	time.Sleep(*warm)
	before := stats(*statsAddr)
	t0 := w.set(true)
	time.Sleep(*dur)
	t1 := w.set(false)
	after := stats(*statsAddr)
	close(stop)

	T := float64(t1-t0) / 1e9
	w.mu.Lock()
	sort.Float64s(w.rtts)
	pct := func(q float64) float64 {
		if len(w.rtts) == 0 {
			return 0
		}
		return w.rtts[int(q*float64(len(w.rtts)-1))] / 1e6
	}
	sum := 0.0
	for _, v := range w.rtts {
		sum += v
	}
	client := map[string]float64{
		"T_s": T, "lambda": float64(w.sent) / T, "X": float64(w.done) / T,
		"L": w.area / float64(t1-t0), "R_ms": sum / float64(max(1, len(w.rtts))) / 1e6,
		"p50_ms": pct(0.5), "p99_ms": pct(0.99), "completions": float64(w.done),
		"Z_ms": w.thinkNs / float64(max(1, w.thinks)) / 1e6,
	}
	w.mu.Unlock()

	server := map[string]map[string]float64{}
	for _, k := range []string{"system", "cpu", "io"} {
		a, b := after[k], before[k]
		Ts := (a["t_ns"] - b["t_ns"]) / 1e9
		dc := a["completions"] - b["completions"]
		server[k] = map[string]float64{
			"T_s": Ts, "lambda": (a["arrivals"] - b["arrivals"]) / Ts, "X": dc / Ts,
			"L": (a["area"] - b["area"]) / 1e9 / Ts, "W_ms": (a["resid_ns"] - b["resid_ns"]) / dc / 1e6,
			"S_ms": (a["busy_ns"] - b["busy_ns"]) / dc / 1e6, "busy_s": (a["busy_ns"] - b["busy_ns"]) / 1e9,
			"n_end": a["n"],
		}
	}
	out := map[string]any{"mode": *mode, "rate": *rate, "n": *nCli, "think_ms": *thinkMs, "seed": *seed,
		"client": client, "server": server, "config": after["config"]}
	json.NewEncoder(os.Stdout).Encode(out)
}
