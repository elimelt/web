package main

import (
	"context"
	"flag"
	"math/rand"
	"sort"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/informers"
	"k8s.io/client-go/tools/cache"
	"k8s.io/client-go/util/workqueue"
)

// miniController is the canonical shape: a shared informer feeding a
// rate-limited workqueue drained by one worker.
type miniController struct {
	queue     workqueue.TypedRateLimitingInterface[string]
	lister    func(key string) (*corev1.ConfigMap, bool)
	events    atomic.Int64
	reconcile func(key string)
	onEvent   func(obj *corev1.ConfigMap)
}

func startController(ctx context.Context, name string, mc *miniController) {
	cs := clientset()
	f := informers.NewSharedInformerFactoryWithOptions(cs, 0,
		informers.WithNamespace(*namespace),
		informers.WithTweakListOptions(func(o *metav1.ListOptions) { o.FieldSelector = "metadata.name=" + name }))
	inf := f.Core().V1().ConfigMaps().Informer()
	_, _ = inf.AddEventHandler(cache.ResourceEventHandlerFuncs{
		UpdateFunc: func(_, newObj any) {
			mc.events.Add(1)
			if mc.onEvent != nil {
				mc.onEvent(newObj.(*corev1.ConfigMap))
			}
			key, _ := cache.MetaNamespaceKeyFunc(newObj)
			mc.queue.Add(key)
		},
	})
	mc.lister = func(key string) (*corev1.ConfigMap, bool) {
		o, ok, _ := inf.GetIndexer().GetByKey(key)
		if !ok {
			return nil, false
		}
		return o.(*corev1.ConfigMap), true
	}
	f.Start(ctx.Done())
	cache.WaitForCacheSync(ctx.Done(), inf.HasSynced)
	go func() {
		for {
			key, shutdown := mc.queue.Get()
			if shutdown {
				return
			}
			mc.reconcile(key)
			mc.queue.Forget(key)
			mc.queue.Done(key)
		}
	}()
}

func coalesceMain() {
	n := flag.Int("n", 200, "number of updates")
	work := flag.Duration("work", 0, "reconcile duration")
	flag.Parse()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cs := clientset()
	ensureNS(ctx, cs)
	name := "coalesce"
	cm := freshConfigMap(ctx, cs, name)

	mc := &miniController{queue: workqueue.NewTypedRateLimitingQueue(workqueue.DefaultTypedControllerRateLimiter[string]())}
	var reconciles atomic.Int64
	var lastSeen atomic.Int64
	var lastDone atomic.Int64 // unix nanos
	mc.reconcile = func(key string) {
		reconciles.Add(1)
		if o, ok := mc.lister(key); ok {
			v, _ := strconv.Atoi(o.Data["n"])
			lastSeen.Store(int64(v))
		}
		if *work > 0 {
			time.Sleep(*work)
		}
		lastDone.Store(time.Now().UnixNano())
	}
	startController(ctx, name, mc)
	time.Sleep(300 * time.Millisecond)

	start := time.Now()
	for i := 1; i <= *n; i++ {
		cm = cm.DeepCopy()
		cm.Data["n"] = strconv.Itoa(i)
		var err error
		cm, err = cs.CoreV1().ConfigMaps(*namespace).Update(ctx, cm, metav1.UpdateOptions{})
		if err != nil {
			panic(err)
		}
	}
	writeEnd := time.Now()
	// wait until the final state has been reconciled and the queue is idle
	deadline := time.Now().Add(60 * time.Second)
	for time.Now().Before(deadline) {
		if lastSeen.Load() == int64(*n) && mc.queue.Len() == 0 && time.Since(time.Unix(0, lastDone.Load())) > time.Second {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	mc.queue.ShutDown()
	emit(map[string]any{
		"exp": "coalesce", "updates": *n, "workMs": ms(*work),
		"events": mc.events.Load(), "reconciles": reconciles.Load(), "lastSeen": lastSeen.Load(),
		"writeMs": ms(writeEnd.Sub(start)),
		"settleMs": ms(time.Unix(0, lastDone.Load()).Sub(writeEnd)),
	})
}

func latencyMain() {
	n := flag.Int("n", 300, "number of updates")
	gapMin := flag.Duration("gap-min", 20*time.Millisecond, "minimum gap between updates")
	gapMax := flag.Duration("gap-max", 40*time.Millisecond, "maximum gap between updates")
	flag.Parse()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cs := clientset()
	ensureNS(ctx, cs)
	name := "latency"
	cm := freshConfigMap(ctx, cs, name)

	var mu sync.Mutex
	tHandler := map[int]time.Time{}
	tWorker := map[int]time.Time{}
	mc := &miniController{queue: workqueue.NewTypedRateLimitingQueue(workqueue.DefaultTypedControllerRateLimiter[string]())}
	mc.onEvent = func(o *corev1.ConfigMap) {
		now := time.Now()
		v, _ := strconv.Atoi(o.Data["n"])
		mu.Lock()
		tHandler[v] = now
		mu.Unlock()
	}
	mc.reconcile = func(key string) {
		now := time.Now()
		if o, ok := mc.lister(key); ok {
			v, _ := strconv.Atoi(o.Data["n"])
			mu.Lock()
			if _, seen := tWorker[v]; !seen {
				tWorker[v] = now
			}
			mu.Unlock()
		}
	}
	startController(ctx, name, mc)
	time.Sleep(300 * time.Millisecond)

	rng := rand.New(rand.NewSource(int64(*runID) + 1))
	t0 := make([]time.Time, *n+1)
	t1 := make([]time.Time, *n+1)
	for i := 1; i <= *n; i++ {
		cm = cm.DeepCopy()
		cm.Data["n"] = strconv.Itoa(i)
		t0[i] = time.Now()
		var err error
		cm, err = cs.CoreV1().ConfigMaps(*namespace).Update(ctx, cm, metav1.UpdateOptions{})
		t1[i] = time.Now()
		if err != nil {
			panic(err)
		}
		gap := *gapMin + time.Duration(rng.Int63n(int64(*gapMax-*gapMin)))
		time.Sleep(gap)
	}
	time.Sleep(time.Second)
	mc.queue.ShutDown()
	mu.Lock()
	defer mu.Unlock()
	var writeRTT, ackToHandler, startToHandler, handlerToWorker []float64
	missing := 0
	for i := 1; i <= *n; i++ {
		h, ok1 := tHandler[i]
		w, ok2 := tWorker[i]
		if !ok1 || !ok2 {
			missing++
			continue
		}
		writeRTT = append(writeRTT, ms(t1[i].Sub(t0[i])))
		ackToHandler = append(ackToHandler, ms(h.Sub(t1[i])))
		startToHandler = append(startToHandler, ms(h.Sub(t0[i])))
		handlerToWorker = append(handlerToWorker, ms(w.Sub(h)))
	}
	emit(map[string]any{
		"exp": "latency", "updates": *n, "missing": missing,
		"writeRTT": quantiles(writeRTT), "ackToHandler": quantiles(ackToHandler),
		"startToHandler": quantiles(startToHandler), "handlerToWorker": quantiles(handlerToWorker),
	})
}

func quantiles(xs []float64) map[string]float64 {
	if len(xs) == 0 {
		return nil
	}
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	q := func(p float64) float64 { return s[int(p*float64(len(s)-1)+0.5)] }
	return map[string]float64{"p10": q(0.10), "p50": q(0.50), "p90": q(0.90), "p99": q(0.99), "max": s[len(s)-1], "min": s[0], "n": float64(len(s))}
}
