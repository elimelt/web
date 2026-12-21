// wqtrace drives the real client-go workqueue (k8s.io/client-go v0.38.0) through
// scripted operation sequences on a fake clock and prints the queue's state after
// every operation as JSON. The figure's model is tested against this output.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"reflect"
	"sort"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/time/rate"
	"k8s.io/client-go/util/workqueue"
	clocktesting "k8s.io/utils/clock/testing"
)

// recordingLimiter wraps the default controller rate limiter and records the
// delay that each When call returned.
type recordingLimiter struct {
	inner workqueue.TypedRateLimiter[string]
	mu    sync.Mutex
	last  time.Duration
}

func (r *recordingLimiter) When(item string) time.Duration {
	d := r.inner.When(item)
	r.mu.Lock()
	r.last = d
	r.mu.Unlock()
	return d
}
func (r *recordingLimiter) Forget(item string)          { r.inner.Forget(item) }
func (r *recordingLimiter) NumRequeues(item string) int { return r.inner.NumRequeues(item) }

type op struct {
	Op   string `json:"op"`
	Item string `json:"item,omitempty"`
	Ms   int    `json:"ms,omitempty"`
}

type state struct {
	Op         op       `json:"op"`
	Got        string   `json:"got,omitempty"`     // item returned by get, "" if the queue was empty
	DelayMs    *float64 `json:"delayMs,omitempty"` // delay chosen by addRateLimited
	Queue      []string `json:"queue"`
	Dirty      []string `json:"dirty"`
	Processing []string `json:"processing"`
	Requeues   map[string]int `json:"requeues"`
	NowMs      int      `json:"nowMs"`
}

// field reads an unexported field of the queue for the trace.
func field(v reflect.Value, name string) reflect.Value {
	f := v.FieldByName(name)
	return reflect.NewAt(f.Type(), unsafe.Pointer(f.UnsafeAddr())).Elem()
}

func setKeys(v reflect.Value) []string {
	out := []string{}
	for _, k := range v.MapKeys() {
		out = append(out, k.String())
	}
	sort.Strings(out)
	return out
}

func runScript(name string, ops []op) []state {
	start := time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC)
	fc := clocktesting.NewFakeClock(start)
	base := workqueue.NewTypedWithConfig[string](workqueue.TypedQueueConfig[string]{Clock: fc})
	dq := workqueue.NewTypedDelayingQueueWithConfig[string](workqueue.TypedDelayingQueueConfig[string]{Clock: fc, Queue: base})
	lim := &recordingLimiter{inner: workqueue.DefaultTypedControllerRateLimiter[string]()}
	q := workqueue.NewTypedRateLimitingQueueWithConfig[string](lim, workqueue.TypedRateLimitingQueueConfig[string]{Clock: fc, DelayingQueue: dq})
	defer q.ShutDown()

	items := map[string]bool{}
	for _, o := range ops {
		if o.Item != "" {
			items[o.Item] = true
		}
	}
	settle := func() { time.Sleep(15 * time.Millisecond) }
	out := []state{}
	for _, o := range ops {
		st := state{Op: o}
		switch o.Op {
		case "add":
			q.Add(o.Item)
		case "get":
			if q.Len() > 0 { // Get would block on an empty queue
				it, _ := q.Get()
				st.Got = it
			}
		case "done":
			q.Done(o.Item)
		case "addRateLimited":
			q.AddRateLimited(o.Item)
			lim.mu.Lock()
			ms := float64(lim.last) / float64(time.Millisecond)
			lim.mu.Unlock()
			st.DelayMs = &ms
		case "addAfter":
			q.AddAfter(o.Item, time.Duration(o.Ms)*time.Millisecond)
		case "forget":
			q.Forget(o.Item)
		case "advance":
			settle()
			fc.Step(time.Duration(o.Ms) * time.Millisecond)
		default:
			panic("unknown op " + o.Op)
		}
		settle()
		v := reflect.ValueOf(base).Elem()
		qv := field(v, "queue")
		// queue is a Queue[T] interface holding *queue[T] (a []T)
		slice := qv.Elem().Elem()
		st.Queue = []string{}
		for i := 0; i < slice.Len(); i++ {
			st.Queue = append(st.Queue, slice.Index(i).String())
		}
		st.Dirty = setKeys(field(v, "dirty"))
		st.Processing = setKeys(field(v, "processing"))
		st.Requeues = map[string]int{}
		for it := range items {
			st.Requeues[it] = q.NumRequeues(it)
		}
		st.NowMs = int(fc.Since(start) / time.Millisecond)
		out = append(out, st)
	}
	_ = name
	return out
}

// bucketTrace reserves tokens from the same token bucket the default controller
// rate limiter uses (10 per second, burst 100) at explicit times, and records the
// delay of each reservation.
func bucketTrace() []map[string]float64 {
	lim := rate.NewLimiter(rate.Limit(10), 100)
	t0 := time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC)
	out := []map[string]float64{}
	reserve := func(ms int) {
		t := t0.Add(time.Duration(ms) * time.Millisecond)
		d := lim.ReserveN(t, 1).DelayFrom(t)
		out = append(out, map[string]float64{"tMs": float64(ms), "delayMs": float64(d) / float64(time.Millisecond)})
	}
	for i := 0; i < 130; i++ {
		reserve(0)
	}
	for _, ms := range []int{1000, 2500, 2600, 5000, 20000, 20000, 20050} {
		reserve(ms)
	}
	return out
}

func wqtrace(scriptPath string) {
	raw, err := os.ReadFile(scriptPath)
	if err != nil {
		panic(err)
	}
	var scripts map[string][]op
	if err := json.Unmarshal(raw, &scripts); err != nil {
		panic(err)
	}
	names := []string{}
	for k := range scripts {
		names = append(names, k)
	}
	sort.Strings(names)
	res := map[string]any{"clientGo": "k8s.io/client-go v0.38.0", "scripts": map[string][]state{}, "bucket": bucketTrace()}
	for _, n := range names {
		res["scripts"].(map[string][]state)[n] = runScript(n, scripts[n])
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", " ")
	if err := enc.Encode(res); err != nil {
		fmt.Fprintln(os.Stderr, err)
	}
}
