package main

import (
	"bufio"
	"bytes"
	"context"
	"flag"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"sync"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/informers"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/tools/cache"
	"k8s.io/utils/ptr"
)

var reqLine = regexp.MustCompile(`^apiserver_request_total\{(.*)\} ([0-9.e+]+)$`)
var labelRe = regexp.MustCompile(`(\w+)="([^"]*)"`)

// podRequests sums apiserver_request_total for pods (by verb) and replicasets ("rs VERB").
func podRequests(ctx context.Context, cs *kubernetes.Clientset) map[string]float64 {
	raw, err := cs.CoreV1().RESTClient().Get().AbsPath("/metrics").DoRaw(ctx)
	if err != nil {
		panic(err)
	}
	out := map[string]float64{}
	sc := bufio.NewScanner(bytes.NewReader(raw))
	sc.Buffer(make([]byte, 1<<20), 1<<24)
	for sc.Scan() {
		m := reqLine.FindStringSubmatch(sc.Text())
		if m == nil {
			continue
		}
		labels := map[string]string{}
		for _, l := range labelRe.FindAllStringSubmatch(m[1], -1) {
			labels[l[1]] = l[2]
		}
		if (labels["resource"] != "pods" && labels["resource"] != "replicasets") || labels["subresource"] != "" {
			continue
		}
		v, _ := strconv.ParseFloat(m[2], 64)
		key := labels["verb"]
		if labels["resource"] == "replicasets" {
			key = "rs " + key
		}
		out[key] += v
	}
	return out
}

func gcMain() {
	nPods := flag.Int("pods", 100, "replicas")
	policy := flag.String("policy", "Background", "Background|Foreground|Orphan")
	flag.Parse()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cs := clientset()
	ensureNS(ctx, cs)
	label := fmt.Sprintf("gc-%d-%d", *runID, time.Now().UnixNano()%100000)

	var mu sync.Mutex
	pods := map[types.UID]bool{}       // live pods with our label
	owned := map[types.UID]bool{}      // live pods that still carry an owner reference
	var podGoneAt []time.Time          // deletion events
	var rsGoneAt time.Time
	var rsMarkedAt time.Time           // deletionTimestamp observed on the owner (foreground)

	f := informers.NewSharedInformerFactoryWithOptions(cs, 0, informers.WithNamespace(*namespace),
		informers.WithTweakListOptions(func(o *metav1.ListOptions) { o.LabelSelector = "app=" + label }))
	podInf := f.Core().V1().Pods().Informer()
	_, _ = podInf.AddEventHandler(cache.ResourceEventHandlerFuncs{
		AddFunc: func(obj any) {
			p := obj.(*corev1.Pod)
			mu.Lock()
			pods[p.UID] = true
			if len(p.OwnerReferences) > 0 {
				owned[p.UID] = true
			}
			mu.Unlock()
		},
		UpdateFunc: func(_, obj any) {
			p := obj.(*corev1.Pod)
			mu.Lock()
			if len(p.OwnerReferences) == 0 {
				delete(owned, p.UID)
			}
			mu.Unlock()
		},
		DeleteFunc: func(obj any) {
			if t, ok := obj.(cache.DeletedFinalStateUnknown); ok {
				obj = t.Obj
			}
			p := obj.(*corev1.Pod)
			mu.Lock()
			delete(pods, p.UID)
			delete(owned, p.UID)
			podGoneAt = append(podGoneAt, time.Now())
			mu.Unlock()
		},
	})
	rsInf := f.Apps().V1().ReplicaSets().Informer()
	_, _ = rsInf.AddEventHandler(cache.ResourceEventHandlerFuncs{
		UpdateFunc: func(_, obj any) {
			rs := obj.(*appsv1.ReplicaSet)
			mu.Lock()
			if rs.DeletionTimestamp != nil && rsMarkedAt.IsZero() {
				rsMarkedAt = time.Now()
			}
			mu.Unlock()
		},
		DeleteFunc: func(obj any) {
			mu.Lock()
			rsGoneAt = time.Now()
			mu.Unlock()
		},
	})
	f.Start(ctx.Done())
	cache.WaitForCacheSync(ctx.Done(), podInf.HasSynced, rsInf.HasSynced)

	rs := &appsv1.ReplicaSet{
		ObjectMeta: metav1.ObjectMeta{Name: label, Labels: map[string]string{"app": label}},
		Spec: appsv1.ReplicaSetSpec{
			Replicas: ptr.To(int32(*nPods)),
			Selector: &metav1.LabelSelector{MatchLabels: map[string]string{"app": label}},
			Template: corev1.PodTemplateSpec{
				ObjectMeta: metav1.ObjectMeta{Labels: map[string]string{"app": label}},
				Spec: corev1.PodSpec{Containers: []corev1.Container{{
					Name: "c", Image: "lab.local/tools:v1", ImagePullPolicy: corev1.PullNever,
					Command: []string{"/bin/tools", "sleep", "3600"},
				}}},
			},
		},
	}
	createStart := time.Now()
	if _, err := cs.AppsV1().ReplicaSets(*namespace).Create(ctx, rs, metav1.CreateOptions{}); err != nil {
		panic(err)
	}
	count := func() (int, int) { mu.Lock(); defer mu.Unlock(); return len(pods), len(owned) }
	for {
		if c, o := count(); c == *nPods && o == *nPods {
			break
		}
		if time.Since(createStart) > 3*time.Minute {
			panic("pods did not appear")
		}
		time.Sleep(10 * time.Millisecond)
	}
	createMs := ms(time.Since(createStart))
	time.Sleep(2 * time.Second) // let the ReplicaSet controller settle (status updates)

	before := podRequests(ctx, cs)
	mu.Lock()
	podGoneAt = nil
	mu.Unlock()
	pol := metav1.DeletionPropagation(*policy)
	delStart := time.Now()
	if err := cs.AppsV1().ReplicaSets(*namespace).Delete(ctx, label, metav1.DeleteOptions{PropagationPolicy: &pol}); err != nil {
		panic(err)
	}
	done := func() bool {
		mu.Lock()
		defer mu.Unlock()
		if rsGoneAt.IsZero() {
			return false
		}
		if pol == metav1.DeletePropagationOrphan {
			return len(owned) == 0
		}
		return len(pods) == 0
	}
	for !done() {
		if time.Since(delStart) > 5*time.Minute {
			panic("deletion did not finish")
		}
		time.Sleep(5 * time.Millisecond)
	}
	var orphanedAt time.Time
	if pol == metav1.DeletePropagationOrphan {
		orphanedAt = time.Now()
	}
	after := podRequests(ctx, cs)
	mu.Lock()
	gone := append([]time.Time(nil), podGoneAt...)
	rsGone := rsGoneAt
	marked := rsMarkedAt
	remaining := len(pods)
	mu.Unlock()
	sort.Slice(gone, func(i, j int) bool { return gone[i].Before(gone[j]) })
	frac := func(p float64) float64 {
		if len(gone) == 0 {
			return -1
		}
		i := int(p*float64(len(gone))+0.999999) - 1
		if i < 0 {
			i = 0
		}
		return ms(gone[i].Sub(delStart))
	}
	reqs := map[string]float64{}
	for v, c := range after {
		if d := c - before[v]; d > 0 {
			reqs[v] = d
		}
	}
	res := map[string]any{
		"exp": "gc", "policy": *policy, "pods": *nPods, "createMs": createMs,
		"ownerGoneMs": ms(rsGone.Sub(delStart)), "podsDeleted": len(gone), "podsRemaining": remaining,
		"firstPodGoneMs": frac(0), "p50PodGoneMs": frac(0.5), "lastPodGoneMs": frac(1.0),
		"podRequests": reqs,
	}
	if !marked.IsZero() {
		res["ownerMarkedMs"] = ms(marked.Sub(delStart))
	}
	if !orphanedAt.IsZero() {
		res["orphanedMs"] = ms(orphanedAt.Sub(delStart))
	}
	emit(res)

	// clean up orphans
	if remaining > 0 {
		_ = cs.CoreV1().Pods(*namespace).DeleteCollection(ctx, metav1.DeleteOptions{GracePeriodSeconds: ptr.To(int64(0))},
			metav1.ListOptions{LabelSelector: "app=" + label})
		for c, _ := count(); c > 0; c, _ = count() {
			time.Sleep(50 * time.Millisecond)
		}
	}
}
