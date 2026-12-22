package main

import (
	"context"
	"flag"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/informers"
	"k8s.io/client-go/tools/cache"
	"k8s.io/client-go/util/retry"
)

// conflictMain runs K writers that each increment a counter in one ConfigMap M
// times with read-modify-write Update calls.
//
//	naive:  GET, increment, UPDATE; a 409 Conflict drops that increment
//	retry:  the same inside retry.RetryOnConflict(retry.DefaultRetry)
//	cache:  read from a shared informer's cache instead of GET, with RetryOnConflict
func conflictMain() {
	k := flag.Int("k", 4, "concurrent writers")
	m := flag.Int("m", 50, "increments per writer")
	mode := flag.String("mode", "naive", "naive|retry|cache")
	flag.Parse()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cs := clientset()
	ensureNS(ctx, cs)
	name := "counter"
	freshConfigMap(ctx, cs, name)
	cms := cs.CoreV1().ConfigMaps(*namespace)

	var lister func() *corev1.ConfigMap
	if *mode == "cache" {
		f := informers.NewSharedInformerFactoryWithOptions(cs, 0,
			informers.WithNamespace(*namespace),
			informers.WithTweakListOptions(func(o *metav1.ListOptions) { o.FieldSelector = "metadata.name=" + name }))
		inf := f.Core().V1().ConfigMaps().Informer()
		f.Start(ctx.Done())
		cache.WaitForCacheSync(ctx.Done(), inf.HasSynced)
		lister = func() *corev1.ConfigMap {
			o, _, _ := inf.GetIndexer().GetByKey(*namespace + "/" + name)
			return o.(*corev1.ConfigMap)
		}
	}

	var attempts, conflicts, lost, exhausted atomic.Int64
	once := func() error {
		var cur *corev1.ConfigMap
		if lister != nil {
			cur = lister().DeepCopy()
		} else {
			var err error
			cur, err = cms.Get(ctx, name, metav1.GetOptions{})
			if err != nil {
				return err
			}
		}
		v, _ := strconv.Atoi(cur.Data["n"])
		cur.Data["n"] = strconv.Itoa(v + 1)
		attempts.Add(1)
		_, err := cms.Update(ctx, cur, metav1.UpdateOptions{})
		if apierrors.IsConflict(err) {
			conflicts.Add(1)
		} else if err != nil {
			panic(err)
		}
		return err
	}
	var wg sync.WaitGroup
	startGate := make(chan struct{})
	start := time.Now()
	for w := 0; w < *k; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-startGate
			for i := 0; i < *m; i++ {
				switch *mode {
				case "naive":
					if once() != nil {
						lost.Add(1)
					}
				default:
					if err := retry.RetryOnConflict(retry.DefaultRetry, once); err != nil {
						exhausted.Add(1)
						lost.Add(1)
					}
				}
			}
		}()
	}
	start = time.Now()
	close(startGate)
	wg.Wait()
	elapsed := time.Since(start)
	final, err := cms.Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		panic(err)
	}
	fv, _ := strconv.Atoi(final.Data["n"])
	emit(map[string]any{
		"exp": "conflict", "mode": *mode, "writers": *k, "perWriter": *m,
		"attempts": attempts.Load(), "conflicts": conflicts.Load(), "lost": lost.Load(), "exhausted": exhausted.Load(),
		"final": fv, "expected": *k * *m, "elapsedMs": ms(elapsed),
	})
}
