// k8sbench drives a kube-apiserver over plain HTTPS (no client-go) to measure
// LIST cost, watch delivery latency, and to record the MVCC trace that the
// note's figure replays. Token and CA come from the lab's static files.
//
//	k8sbench create -server URL -ns bench-10k -n 10000 -c 32
//	k8sbench list   -server URL -ns bench-10k -mode consistent -accept json -reps 5
//	k8sbench watchlat -server URL -ns wl -watchers 100 -n 200
//	k8sbench trace  -server URL -nocache URL2 -etcd 127.0.0.1:2389 -ns trace
package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var token = "admin-token"

func newClient() *http.Client {
	pem, err := os.ReadFile("/opt/k8s/cluster/pki/ca.crt")
	if err != nil {
		panic(err)
	}
	pool := x509.NewCertPool()
	pool.AppendCertsFromPEM(pem)
	tr := &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool}, ForceAttemptHTTP2: true, MaxIdleConnsPerHost: 64, DisableCompression: true}
	return &http.Client{Transport: tr}
}

type resp struct {
	code  int
	body  []byte
	ttfb  time.Duration
	total time.Duration
}

func do(c *http.Client, method, u, accept string, body []byte) resp {
	var rd io.Reader
	if body != nil {
		rd = bytes.NewReader(body)
	}
	req, _ := http.NewRequest(method, u, rd)
	req.Header.Set("Authorization", "Bearer "+token)
	if accept != "" {
		req.Header.Set("Accept", accept)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	t0 := time.Now()
	r, err := c.Do(req)
	if err != nil {
		panic(err)
	}
	ttfb := time.Since(t0)
	b, err := io.ReadAll(r.Body)
	r.Body.Close()
	if err != nil {
		panic(err)
	}
	return resp{r.StatusCode, b, ttfb, time.Since(t0)}
}

func cm(ns, name string, size int, rv string, v string) []byte {
	m := map[string]any{
		"apiVersion": "v1", "kind": "ConfigMap",
		"metadata": map[string]any{"name": name, "namespace": ns, "labels": map[string]string{"app": "bench", "shard": strconv.Itoa(len(name) % 7)}},
		"data":     map[string]string{"payload": strings.Repeat("x", size), "v": v},
	}
	if rv != "" {
		m["metadata"].(map[string]any)["resourceVersion"] = rv
	}
	b, _ := json.Marshal(m)
	return b
}

func ensureNS(c *http.Client, server, ns string) {
	b, _ := json.Marshal(map[string]any{"apiVersion": "v1", "kind": "Namespace", "metadata": map[string]any{"name": ns}})
	r := do(c, "POST", server+"/api/v1/namespaces", "", b)
	if r.code != 201 && r.code != 409 {
		panic(fmt.Sprintf("ns %d %s", r.code, r.body))
	}
}

func procCPU(pid int) float64 { // utime+stime seconds
	if pid == 0 {
		return 0
	}
	b, err := os.ReadFile(fmt.Sprintf("/proc/%d/stat", pid))
	if err != nil {
		return 0
	}
	s := string(b)
	f := strings.Fields(s[strings.LastIndex(s, ")")+2:])
	u, _ := strconv.ParseFloat(f[11], 64)
	st, _ := strconv.ParseFloat(f[12], 64)
	return (u + st) / 100
}

func emit(m map[string]any) {
	b, _ := json.Marshal(m)
	fmt.Println(string(b))
}

func main() {
	if len(os.Args) < 2 {
		panic("subcommand")
	}
	fs := flag.NewFlagSet(os.Args[1], flag.ExitOnError)
	server := fs.String("server", "https://127.0.0.1:6444", "")
	nocache := fs.String("nocache", "", "API server with the configmaps watch cache disabled")
	etcdEP := fs.String("etcd", "127.0.0.1:2389", "")
	ns := fs.String("ns", "bench", "")
	n := fs.Int("n", 1000, "")
	conc := fs.Int("c", 32, "")
	size := fs.Int("size", 1000, "")
	mode := fs.String("mode", "consistent", "rv0|consistent|paged|watchlist")
	accept := fs.String("accept", "json", "json|proto")
	limit := fs.Int("limit", 500, "")
	reps := fs.Int("reps", 5, "")
	apiPid := fs.Int("apipid", 0, "")
	etcdPid := fs.Int("etcdpid", 0, "")
	watchers := fs.Int("watchers", 1, "")
	label := fs.String("label", "", "")
	gap := fs.Duration("gap", 20*time.Millisecond, "")
	fs.Parse(os.Args[2:])
	c := newClient()

	switch os.Args[1] {
	case "create":
		ensureNS(c, *server, *ns)
		var next int64 = -1
		var wg sync.WaitGroup
		t0 := time.Now()
		for g := 0; g < *conc; g++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for {
					i := atomic.AddInt64(&next, 1)
					if i >= int64(*n) {
						return
					}
					r := do(c, "POST", fmt.Sprintf("%s/api/v1/namespaces/%s/configmaps", *server, *ns), "", cm(*ns, fmt.Sprintf("cm-%06d", i), *size, "", "1"))
					if r.code != 201 && r.code != 409 {
						panic(fmt.Sprintf("%d %s", r.code, r.body))
					}
				}
			}()
		}
		wg.Wait()
		emit(map[string]any{"op": "create", "ns": *ns, "n": *n, "secs": time.Since(t0).Seconds()})

	case "list":
		acc := "application/json"
		if *accept == "proto" {
			acc = "application/vnd.kubernetes.protobuf"
		}
		base := fmt.Sprintf("%s/api/v1/namespaces/%s/configmaps", *server, *ns)
		for r := 0; r < *reps; r++ {
			a0, e0 := procCPU(*apiPid), procCPU(*etcdPid)
			t0 := time.Now()
			bytesTotal, items, pages := 0, 0, 0
			var ttfb time.Duration
			switch *mode {
			case "rv0", "consistent":
				u := base
				if *mode == "rv0" {
					u += "?resourceVersion=0"
				}
				x := do(c, "GET", u, acc, nil)
				if x.code != 200 {
					panic(fmt.Sprintf("%d %s", x.code, x.body[:200]))
				}
				bytesTotal, pages, ttfb = len(x.body), 1, x.ttfb
				items = -1
			case "paged":
				cont := ""
				for {
					u := fmt.Sprintf("%s?limit=%d", base, *limit)
					if cont != "" {
						u += "&continue=" + url.QueryEscape(cont)
					}
					x := do(c, "GET", u, "application/json", nil)
					if x.code != 200 {
						panic(fmt.Sprintf("%d %s", x.code, x.body))
					}
					if pages == 0 {
						ttfb = x.ttfb
					}
					pages++
					bytesTotal += len(x.body)
					// The list's metadata (with the continue token) precedes items; read it
					// without decoding the items, so the client does no per-object work.
					cont = continueToken(x.body)
					items += bytes.Count(x.body, []byte(`"uid":"`))
					if cont == "" {
						break
					}
				}
			case "watchlist":
				u := base + "?watch=1&sendInitialEvents=true&allowWatchBookmarks=true&resourceVersionMatch=NotOlderThan&resourceVersion="
				req, _ := http.NewRequest("GET", u, nil)
				req.Header.Set("Authorization", "Bearer "+token)
				req.Header.Set("Accept", "application/json")
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
				req = req.WithContext(ctx)
				hr, err := c.Do(req)
				if err != nil {
					panic(err)
				}
				ttfb = time.Since(t0)
				// Scan the stream for the initial-events-end bookmark without decoding
				// events, so the client does no per-object work.
				marker := []byte(`"k8s.io/initial-events-end":"true"`)
				buf := make([]byte, 1<<20)
				var tail []byte
				n := 0
				for {
					k, err := hr.Body.Read(buf)
					n += k
					chunk := append(tail, buf[:k]...)
					items += bytes.Count(chunk[len(tail):], []byte(`"type":"ADDED"`))
					if bytes.Contains(chunk, marker) {
						break
					}
					if err != nil {
						panic(err)
					}
					tail = append([]byte(nil), chunk[max(0, len(chunk)-64):]...)
				}
				cr := &countReader{n: n}
				bytesTotal = cr.n
				cancel()
				hr.Body.Close()
			}
			el := time.Since(t0)
			emit(map[string]any{"op": "list", "label": *label, "server": *server, "ns": *ns, "mode": *mode, "accept": *accept, "limit": *limit,
				"ms": float64(el.Microseconds()) / 1000, "ttfb_ms": float64(ttfb.Microseconds()) / 1000, "bytes": bytesTotal, "items": items, "pages": pages,
				"api_cpu_s": procCPU(*apiPid) - a0, "etcd_cpu_s": procCPU(*etcdPid) - e0})
			time.Sleep(200 * time.Millisecond)
		}

	case "watchlat":
		ensureNS(c, *server, *ns)
		base := fmt.Sprintf("%s/api/v1/namespaces/%s/configmaps", *server, *ns)
		x := do(c, "POST", base, "", cm(*ns, "probe", 100, "", "0"))
		if x.code != 201 && x.code != 409 {
			panic(string(x.body))
		}
		x = do(c, "GET", base+"/probe", "", nil)
		var obj struct {
			Metadata struct{ ResourceVersion string } `json:"metadata"`
		}
		json.Unmarshal(x.body, &obj)
		rv := obj.Metadata.ResourceVersion
		// one transport per 100 watchers (HTTP/2 stream limit per connection)
		recv := make([]map[string]time.Time, *watchers)
		var mu sync.Mutex
		var ready sync.WaitGroup
		ctx, cancel := context.WithCancel(context.Background())
		var wc *http.Client
		for w := 0; w < *watchers; w++ {
			if w%100 == 0 {
				wc = newClient()
			}
			recv[w] = map[string]time.Time{}
			ready.Add(1)
			go func(w int, wc *http.Client) {
				req, _ := http.NewRequestWithContext(ctx, "GET", base+"?watch=1&fieldSelector=metadata.name%3Dprobe&resourceVersion="+rv, nil)
				req.Header.Set("Authorization", "Bearer "+token)
				hr, err := wc.Do(req)
				ready.Done()
				if err != nil {
					return
				}
				dec := json.NewDecoder(bufio.NewReader(hr.Body))
				for {
					var ev struct {
						Type   string `json:"type"`
						Object struct {
							Metadata struct{ ResourceVersion string } `json:"metadata"`
						} `json:"object"`
					}
					if err := dec.Decode(&ev); err != nil {
						return
					}
					t := time.Now()
					mu.Lock()
					recv[w][ev.Object.Metadata.ResourceVersion] = t
					mu.Unlock()
				}
			}(w, wc)
		}
		ready.Wait()
		time.Sleep(time.Second)
		type wr struct {
			rv     string
			t0, t1 time.Time
		}
		var writes []wr
		for i := 0; i < *n; i++ {
			t0 := time.Now()
			x := do(c, "PUT", base+"/probe", "", cm(*ns, "probe", 100, "", strconv.Itoa(i+1)))
			t1 := time.Now()
			if x.code != 200 {
				panic(string(x.body))
			}
			json.Unmarshal(x.body, &obj)
			writes = append(writes, wr{obj.Metadata.ResourceVersion, t0, t1})
			time.Sleep(*gap)
		}
		time.Sleep(2 * time.Second)
		cancel()
		mu.Lock()
		var fromStart, fromAck, put, lastWatcher []float64
		missing := 0
		for _, w := range writes {
			put = append(put, float64(w.t1.Sub(w.t0).Microseconds())/1000)
			var last time.Time
			for k := range recv {
				t, ok := recv[k][w.rv]
				if !ok {
					missing++
					continue
				}
				fromStart = append(fromStart, float64(t.Sub(w.t0).Microseconds())/1000)
				fromAck = append(fromAck, float64(t.Sub(w.t1).Microseconds())/1000)
				if t.After(last) {
					last = t
				}
			}
			lastWatcher = append(lastWatcher, float64(last.Sub(w.t0).Microseconds())/1000)
		}
		mu.Unlock()
		emit(map[string]any{"op": "watchlat", "label": *label, "server": *server, "watchers": *watchers, "writes": *n, "missing": missing,
			"put_ms": quant(put), "write_to_event_ms": quant(fromStart), "ack_to_event_ms": quant(fromAck), "write_to_last_watcher_ms": quant(lastWatcher)})

	case "trace":
		runTrace(c, *server, *nocache, *etcdEP, *ns)
	}
}

type countReader struct {
	r io.Reader
	n int
}

func (c *countReader) Read(p []byte) (int, error) {
	k, err := c.r.Read(p)
	c.n += k
	return k, err
}

func continueToken(b []byte) string {
	head := b[:min(len(b), 4096)]
	i := bytes.Index(head, []byte(`"continue":"`))
	if i < 0 {
		return ""
	}
	rest := head[i+len(`"continue":"`):]
	j := bytes.IndexByte(rest, '"')
	return string(rest[:j])
}

func quant(xs []float64) map[string]float64 {
	if len(xs) == 0 {
		return nil
	}
	sort.Float64s(xs)
	at := func(p float64) float64 { return xs[int(p*float64(len(xs)-1))] }
	return map[string]float64{"p10": at(.1), "p50": at(.5), "p90": at(.9), "p99": at(.99), "max": xs[len(xs)-1], "n": float64(len(xs))}
}
