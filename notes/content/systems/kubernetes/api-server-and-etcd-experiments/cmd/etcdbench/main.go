// etcdbench measures etcd put latency and throughput with the official Go
// client: a sequential loop (one put in flight) and C concurrent clients.
// It also times write+fdatasync of 4 KiB on the data directory's disk.
//
//	etcdbench -endpoint 127.0.0.1:2399 -mode seq -n 2000 -size 1024
//	etcdbench -endpoint 127.0.0.1:2399 -mode conc -clients 64 -dur 5s
//	etcdbench -mode fsync -dir /var/lib/k8s-cp2 -n 2000
//
// Prints one JSON line per run.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"syscall"
	"time"

	clientv3 "go.etcd.io/etcd/client/v3"
)

func q(xs []float64, p float64) float64 {
	if len(xs) == 0 {
		return 0
	}
	i := int(p * float64(len(xs)-1))
	return xs[i]
}

func summary(lat []time.Duration) map[string]float64 {
	xs := make([]float64, len(lat))
	for i, d := range lat {
		xs[i] = float64(d.Microseconds()) / 1000
	}
	sort.Float64s(xs)
	return map[string]float64{"p50_ms": q(xs, .5), "p90_ms": q(xs, .9), "p99_ms": q(xs, .99), "max_ms": xs[len(xs)-1], "n": float64(len(xs))}
}

func main() {
	ep := flag.String("endpoint", "127.0.0.1:2399", "")
	mode := flag.String("mode", "seq", "seq|conc|fsync")
	n := flag.Int("n", 2000, "")
	size := flag.Int("size", 1024, "")
	clients := flag.Int("clients", 16, "")
	conns := flag.Int("conns", 4, "")
	dur := flag.Duration("dur", 5*time.Second, "")
	dir := flag.String("dir", "/tmp", "")
	label := flag.String("label", "", "")
	flag.Parse()
	out := map[string]any{"mode": *mode, "size": *size, "label": *label, "time": time.Now().UTC().Format(time.RFC3339)}
	val := string(make([]byte, *size))

	switch *mode {
	case "fsync":
		f, err := os.Create(filepath.Join(*dir, "fsync.test"))
		if err != nil {
			panic(err)
		}
		defer os.Remove(f.Name())
		buf := make([]byte, 4096)
		lat := make([]time.Duration, 0, *n)
		for i := 0; i < *n; i++ {
			t := time.Now()
			if _, err := f.Write(buf); err != nil {
				panic(err)
			}
			if err := syscall.Fdatasync(int(f.Fd())); err != nil {
				panic(err)
			}
			lat = append(lat, time.Since(t))
		}
		out["lat"] = summary(lat)
	case "seq":
		c, err := clientv3.New(clientv3.Config{Endpoints: []string{*ep}, DialTimeout: 5 * time.Second})
		if err != nil {
			panic(err)
		}
		defer c.Close()
		ctx := context.Background()
		for i := 0; i < 50; i++ { // warm-up
			c.Put(ctx, fmt.Sprintf("/bench/w%d", i), val)
		}
		lat := make([]time.Duration, 0, *n)
		t0 := time.Now()
		for i := 0; i < *n; i++ {
			t := time.Now()
			if _, err := c.Put(ctx, fmt.Sprintf("/bench/k%06d", i%1000), val); err != nil {
				panic(err)
			}
			lat = append(lat, time.Since(t))
		}
		out["lat"] = summary(lat)
		out["ops_per_s"] = float64(*n) / time.Since(t0).Seconds()
	case "conc":
		cs := make([]*clientv3.Client, *conns)
		for i := range cs {
			c, err := clientv3.New(clientv3.Config{Endpoints: []string{*ep}, DialTimeout: 5 * time.Second})
			if err != nil {
				panic(err)
			}
			defer c.Close()
			cs[i] = c
		}
		ctx := context.Background()
		var mu sync.Mutex
		var all []time.Duration
		var wg sync.WaitGroup
		stop := time.Now().Add(*dur)
		t0 := time.Now()
		for g := 0; g < *clients; g++ {
			wg.Add(1)
			go func(g int) {
				defer wg.Done()
				c := cs[g%len(cs)]
				var lat []time.Duration
				for i := 0; time.Now().Before(stop); i++ {
					t := time.Now()
					if _, err := c.Put(ctx, fmt.Sprintf("/bench/c%03d/%04d", g, i%100), val); err != nil {
						panic(err)
					}
					lat = append(lat, time.Since(t))
				}
				mu.Lock()
				all = append(all, lat...)
				mu.Unlock()
			}(g)
		}
		wg.Wait()
		el := time.Since(t0).Seconds()
		out["clients"] = *clients
		out["conns"] = *conns
		out["lat"] = summary(all)
		out["ops_per_s"] = float64(len(all)) / el
	}
	b, _ := json.Marshal(out)
	fmt.Println(string(b))
}
