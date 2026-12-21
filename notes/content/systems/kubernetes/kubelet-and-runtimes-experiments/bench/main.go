// p5bench: timing harness for "Kubernetes Internals, Part 5".
//
//	p5bench cri   -runs 3 -n 30 -out cri.jsonl        time CRI calls directly (pod network and host network)
//	p5bench pod   -runs 3 -n 40 -out pod.jsonl        pods through the API server and kubelet
//	p5bench grace -runs 3 -n 6  -out grace.jsonl      deletion of a running pod, with and without a SIGTERM handler
//
// Every timestamp is time.Now() on the node, in Unix nanoseconds, so it can be
// joined with the kubelet's and containerd's log timestamps (same clock).
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"math/rand"
	"os"
	"strings"
	"sync"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/watch"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/tools/clientcmd"
	cri "k8s.io/cri-api/pkg/apis/runtime/v1"
)

const (
	criSock = "unix:///run/containerd-k8s/containerd.sock"
	image   = "lab.local/tools:v1"
	pauseIm = "registry.k8s.io/pause:3.10.1"
)

func now() int64 { return time.Now().UnixNano() }

func ms(t0 int64) float64 { return float64(now()-t0) / 1e6 }

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func criClient() cri.RuntimeServiceClient {
	conn, err := grpc.NewClient(criSock, grpc.WithTransportCredentials(insecure.NewCredentials()))
	must(err)
	return cri.NewRuntimeServiceClient(conn)
}

// ---------- cri: direct CRI calls ----------

func runCRI(runs, n int, out *os.File) {
	rt := criClient()
	ctx := context.Background()
	for run := 1; run <= runs; run++ {
		for _, hostnet := range []bool{false, true} {
			for i := 0; i < n; i++ {
				uid := fmt.Sprintf("p5cri-%d-%d-%d", run, i, rand.Int63())
				netMode := cri.NamespaceMode_POD
				variant := "podnet"
				if hostnet {
					netMode, variant = cri.NamespaceMode_NODE, "hostnet"
				}
				logDir := "/tmp/p5cri/" + uid
				must(os.MkdirAll(logDir, 0o755))
				sbCfg := &cri.PodSandboxConfig{
					Metadata:     &cri.PodSandboxMetadata{Name: fmt.Sprintf("p5cri-%s-%d-%d", variant, run, i), Uid: uid, Namespace: "p5cri"},
					Hostname:     "p5cri",
					LogDirectory: logDir,
					Labels:       map[string]string{"p5bench": "cri"},
					Linux: &cri.LinuxPodSandboxConfig{
						CgroupParent: "/p5cri",
						SecurityContext: &cri.LinuxSandboxSecurityContext{
							NamespaceOptions: &cri.NamespaceOption{Network: netMode, Pid: cri.NamespaceMode_CONTAINER, Ipc: cri.NamespaceMode_POD},
						},
					},
				}
				if hostnet {
					sbCfg.Hostname = "" // the host's UTS namespace is shared too
				}
				r := map[string]any{"run": run, "i": i, "variant": variant, "uid": uid}
				// The kubelet's housekeeping stops sandboxes it did not create ("orphaned pod"); a
				// trial it interrupts fails here and is recorded with its error instead of a timing.
				var sbID, cID string
				fail := func(step string, err error) {
					r["error"] = step + ": " + err.Error()
					if cID != "" {
						rt.RemoveContainer(ctx, &cri.RemoveContainerRequest{ContainerId: cID})
					}
					if sbID != "" {
						rt.StopPodSandbox(ctx, &cri.StopPodSandboxRequest{PodSandboxId: sbID})
						rt.RemovePodSandbox(ctx, &cri.RemovePodSandboxRequest{PodSandboxId: sbID})
					}
				}
				func() {
					t := now()
					r["t_start"] = t
					sb, err := rt.RunPodSandbox(ctx, &cri.RunPodSandboxRequest{Config: sbCfg})
					if err != nil {
						fail("RunPodSandbox", err)
						return
					}
					sbID = sb.PodSandboxId
					r["runpodsandbox_ms"] = ms(t)
					t = now()
					cc, err := rt.CreateContainer(ctx, &cri.CreateContainerRequest{
						PodSandboxId: sbID,
						Config: &cri.ContainerConfig{
							Metadata: &cri.ContainerMetadata{Name: "c"},
							Image:    &cri.ImageSpec{Image: image},
							Command:  []string{"/bin/tools", "sleep", "1e9"},
							LogPath:  "c.log",
							Linux:    &cri.LinuxContainerConfig{},
						},
						SandboxConfig: sbCfg,
					})
					if err != nil {
						fail("CreateContainer", err)
						return
					}
					cID = cc.ContainerId
					r["createcontainer_ms"] = ms(t)
					steps := []struct {
						key string
						f   func() error
					}{
						{"startcontainer_ms", func() error { _, e := rt.StartContainer(ctx, &cri.StartContainerRequest{ContainerId: cID}); return e }},
						{"stopcontainer_ms", func() error { _, e := rt.StopContainer(ctx, &cri.StopContainerRequest{ContainerId: cID, Timeout: 0}); return e }},
						{"removecontainer_ms", func() error { _, e := rt.RemoveContainer(ctx, &cri.RemoveContainerRequest{ContainerId: cID}); return e }},
						{"stoppodsandbox_ms", func() error { _, e := rt.StopPodSandbox(ctx, &cri.StopPodSandboxRequest{PodSandboxId: sbID}); return e }},
						{"removepodsandbox_ms", func() error { _, e := rt.RemovePodSandbox(ctx, &cri.RemovePodSandboxRequest{PodSandboxId: sbID}); return e }},
					}
					for _, st := range steps {
						t = now()
						if err := st.f(); err != nil {
							fail(st.key, err)
							return
						}
						r[st.key] = ms(t)
					}
				}()
				r["sandbox_id"] = sbID
				r["container_id"] = cID
				os.RemoveAll(logDir)
				b, _ := json.Marshal(r)
				out.Write(append(b, '\n'))
				time.Sleep(100 * time.Millisecond)
			}
			fmt.Fprintln(os.Stderr, "cri run", run, variant(hostnet), "done")
		}
	}
}

func variant(h bool) string {
	if h {
		return "hostnet"
	}
	return "podnet"
}

// ---------- pod: through the API server and kubelet ----------

type podTimes struct {
	mu     sync.Mutex
	ev     map[string]int64 // first time each observation was made
	rv     []string
	podUID string
	cid    string
	done   chan struct{}
	gone   chan struct{}
}

func (p *podTimes) mark(k string, t int64) {
	if _, ok := p.ev[k]; !ok {
		p.ev[k] = t
	}
}

type watcher struct {
	mu   sync.Mutex
	pods map[string]*podTimes
}

func (w *watcher) get(name string) *podTimes {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.pods[name]
}

func (w *watcher) loop(ch <-chan watch.Event) {
	for e := range ch {
		t := now()
		pod, ok := e.Object.(*corev1.Pod)
		if !ok {
			continue
		}
		p := w.get(pod.Name)
		if p == nil {
			continue
		}
		p.mu.Lock()
		p.mark("w_"+strings.ToLower(string(e.Type)), t)
		if pod.Spec.NodeName != "" {
			p.mark("w_bound", t)
		}
		for _, c := range pod.Status.Conditions {
			if c.Status == corev1.ConditionTrue {
				p.mark("w_cond_"+string(c.Type), t)
			}
		}
		for _, cs := range pod.Status.ContainerStatuses {
			if cs.ContainerID != "" {
				p.cid = strings.TrimPrefix(cs.ContainerID, "containerd://")
			}
			if cs.State.Running != nil {
				p.mark("w_running", t)
			}
			if cs.State.Terminated != nil {
				p.mark("w_terminated", t)
			}
		}
		if pod.Status.Phase != "" {
			p.mark("w_phase_"+string(pod.Status.Phase), t)
		}
		p.podUID = string(pod.UID)
		if _, ok := p.ev["w_terminated"]; ok {
			select {
			case <-p.done:
			default:
				close(p.done)
			}
		}
		if e.Type == watch.Deleted {
			select {
			case <-p.gone:
			default:
				close(p.gone)
			}
		}
		p.mu.Unlock()
	}
}

func client() *kubernetes.Clientset {
	cfg, err := clientcmd.BuildConfigFromFlags("", "/opt/k8s/cluster/cp0.kubeconfig")
	must(err)
	cfg.QPS, cfg.Burst = 100, 200
	return kubernetes.NewForConfigOrDie(cfg)
}

func ensureNS(cs *kubernetes.Clientset, ns string) {
	_, err := cs.CoreV1().Namespaces().Get(context.Background(), ns, metav1.GetOptions{})
	if err != nil {
		_, err = cs.CoreV1().Namespaces().Create(context.Background(), &corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: ns}}, metav1.CreateOptions{})
		must(err)
	}
}

func criInfo(rt cri.RuntimeServiceClient, podUID, cid string, r map[string]any) {
	ctx := context.Background()
	if cid != "" {
		st, err := rt.ContainerStatus(ctx, &cri.ContainerStatusRequest{ContainerId: cid})
		if err == nil && st.Status != nil {
			r["cri_container_created"] = st.Status.CreatedAt
			r["cri_container_started"] = st.Status.StartedAt
			r["cri_container_finished"] = st.Status.FinishedAt
			r["cri_exit_code"] = st.Status.ExitCode
		}
	}
	sbs, err := rt.ListPodSandbox(ctx, &cri.ListPodSandboxRequest{Filter: &cri.PodSandboxFilter{LabelSelector: map[string]string{"io.kubernetes.pod.uid": podUID}}})
	if err == nil && len(sbs.Items) > 0 {
		r["sandbox_id"] = sbs.Items[0].Id
		r["cri_sandbox_created"] = sbs.Items[0].CreatedAt
	}
	r["container_id"] = cid
}

func newWatcher(cs *kubernetes.Clientset, ns string) *watcher {
	w := &watcher{pods: map[string]*podTimes{}}
	wi, err := cs.CoreV1().Pods(ns).Watch(context.Background(), metav1.ListOptions{})
	must(err)
	go w.loop(wi.ResultChan())
	return w
}

func (w *watcher) add(name string) *podTimes {
	p := &podTimes{ev: map[string]int64{}, done: make(chan struct{}), gone: make(chan struct{})}
	w.mu.Lock()
	w.pods[name] = p
	w.mu.Unlock()
	return p
}

func runPods(runs, n int, out *os.File, ns string) {
	cs := client()
	ensureNS(cs, ns)
	rt := criClient()
	w := newWatcher(cs, ns)
	time.Sleep(500 * time.Millisecond)
	grace := int64(5)
	for run := 1; run <= runs; run++ {
		for i := 0; i < n; i++ {
			name := fmt.Sprintf("p5-r%d-%02d", run, i)
			sleepS := 1.5 + rand.Float64()
			p := w.add(name)
			pod := &corev1.Pod{
				ObjectMeta: metav1.ObjectMeta{Name: name, Labels: map[string]string{"p5bench": "pod"}},
				Spec: corev1.PodSpec{
					NodeName:                      "vm",
					RestartPolicy:                 corev1.RestartPolicyNever,
					TerminationGracePeriodSeconds: &grace,
					Containers: []corev1.Container{{
						Name: "c", Image: image, ImagePullPolicy: corev1.PullNever,
						Command: []string{"/bin/tools", "sleep", fmt.Sprintf("%.3f", sleepS)},
					}},
				},
			}
			r := map[string]any{"run": run, "i": i, "name": name, "sleep_s": sleepS}
			r["t_create_req"] = now()
			_, err := cs.CoreV1().Pods(ns).Create(context.Background(), pod, metav1.CreateOptions{})
			must(err)
			r["t_create_resp"] = now()
			select {
			case <-p.done:
			case <-time.After(60 * time.Second):
				r["timeout"] = "terminated"
			}
			p.mu.Lock()
			uid, cid := p.podUID, p.cid
			p.mu.Unlock()
			criInfo(rt, uid, cid, r)
			r["pod_uid"] = uid
			r["t_delete_req"] = now()
			must(cs.CoreV1().Pods(ns).Delete(context.Background(), name, metav1.DeleteOptions{}))
			select {
			case <-p.gone:
			case <-time.After(60 * time.Second):
				r["timeout"] = "deleted"
			}
			p.mu.Lock()
			for k, v := range p.ev {
				r[k] = v
			}
			p.mu.Unlock()
			b, _ := json.Marshal(r)
			out.Write(append(b, '\n'))
			time.Sleep(time.Duration(200+rand.Intn(300)) * time.Millisecond)
		}
		fmt.Fprintln(os.Stderr, "pod run", run, "done")
	}
}

// ---------- grace: deleting a running pod ----------

func runGrace(runs, n int, out *os.File, ns string) {
	cs := client()
	ensureNS(cs, ns)
	rt := criClient()
	w := newWatcher(cs, ns)
	time.Sleep(500 * time.Millisecond)
	grace := int64(3)
	for run := 1; run <= runs; run++ {
		for _, kind := range []string{"no-handler", "handler"} {
			for i := 0; i < n; i++ {
				name := fmt.Sprintf("p5g-%s-r%d-%d", kind, run, i)
				c := corev1.Container{Name: "c", Image: image, ImagePullPolicy: corev1.PullNever, Command: []string{"/bin/tools", "sleep", "1e9"}}
				if kind == "handler" {
					// /pause installs handlers for SIGTERM and SIGINT and exits on them.
					c = corev1.Container{Name: "c", Image: pauseIm, ImagePullPolicy: corev1.PullNever}
				}
				p := w.add(name)
				pod := &corev1.Pod{
					ObjectMeta: metav1.ObjectMeta{Name: name, Labels: map[string]string{"p5bench": "grace"}},
					Spec:       corev1.PodSpec{NodeName: "vm", RestartPolicy: corev1.RestartPolicyNever, TerminationGracePeriodSeconds: &grace, Containers: []corev1.Container{c}},
				}
				r := map[string]any{"run": run, "i": i, "name": name, "kind": kind, "grace_s": grace}
				_, err := cs.CoreV1().Pods(ns).Create(context.Background(), pod, metav1.CreateOptions{})
				must(err)
				for {
					p.mu.Lock()
					_, ok := p.ev["w_running"]
					p.mu.Unlock()
					if ok {
						break
					}
					time.Sleep(20 * time.Millisecond)
				}
				time.Sleep(time.Duration(500+rand.Intn(500)) * time.Millisecond)
				r["t_delete_req"] = now()
				must(cs.CoreV1().Pods(ns).Delete(context.Background(), name, metav1.DeleteOptions{}))
				select {
				case <-p.gone:
				case <-time.After(60 * time.Second):
					r["timeout"] = "deleted"
				}
				p.mu.Lock()
				uid, cid := p.podUID, p.cid
				for k, v := range p.ev {
					r[k] = v
				}
				p.mu.Unlock()
				criInfo(rt, uid, cid, r) // usually gone by now; recorded when still present
				r["pod_uid"] = uid
				b, _ := json.Marshal(r)
				out.Write(append(b, '\n'))
				time.Sleep(300 * time.Millisecond)
			}
		}
		fmt.Fprintln(os.Stderr, "grace run", run, "done")
	}
}

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: p5bench cri|pod|grace [flags]")
		os.Exit(2)
	}
	fs := flag.NewFlagSet(os.Args[1], flag.ExitOnError)
	runs := fs.Int("runs", 3, "runs")
	n := fs.Int("n", 30, "trials per run (per variant)")
	outPath := fs.String("out", "out.jsonl", "output JSONL (appended)")
	ns := fs.String("ns", "p5", "namespace")
	seed := fs.Int64("seed", 1, "random seed")
	must(fs.Parse(os.Args[2:]))
	rand.Seed(*seed)
	out, err := os.OpenFile(*outPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	must(err)
	defer out.Close()
	switch os.Args[1] {
	case "cri":
		runCRI(*runs, *n, out)
	case "pod":
		runPods(*runs, *n, out, *ns)
	case "grace":
		runGrace(*runs, *n, out, *ns)
	}
}
