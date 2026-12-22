// ctlexp: experiments on client-go controller machinery against a real API server.
//
//	ctlexp wqtrace SCRIPTS.json            real workqueue trace for the figure
//	ctlexp coalesce  -n 200 -work 10ms     N rapid updates, count reconciles
//	ctlexp latency   -n 300                write -> handler -> worker latency
//	ctlexp conflict  -k 8 -m 50 -mode retry concurrent writers on one object
//	ctlexp gc        -pods 100 -policy Background  cascading deletion time
//	ctlexp lecand    -id a                 a leader-election candidate (Lease)
//
// All experiment output is one JSON object per line on stdout.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"net/http"
	"os"
	"time"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
)

var (
	kubeconfig = flag.String("kubeconfig", "/opt/k8s/cluster/cp3.kubeconfig", "kubeconfig")
	namespace  = flag.String("ns", "exp", "namespace")
	runID      = flag.Int("run", 0, "run number, copied into the output")
	logURLs    = flag.Bool("log-urls", false, "log the URL of every request to stderr")
)

// emit writes one JSON line.
func emit(v map[string]any) {
	v["run"] = *runID
	b, _ := json.Marshal(v)
	fmt.Println(string(b))
}

type urlLogger struct{ rt http.RoundTripper }

func (u urlLogger) RoundTrip(r *http.Request) (*http.Response, error) {
	fmt.Fprintf(os.Stderr, "REQ %s %s\n", r.Method, r.URL.RequestURI())
	return u.rt.RoundTrip(r)
}

func config() *rest.Config {
	cfg, err := clientcmd.BuildConfigFromFlags("", *kubeconfig)
	if err != nil {
		panic(err)
	}
	// The client-side limiter defaults to 5 QPS / burst 10; lift it so that the
	// API server, not the client, sets the pace of the experiments.
	cfg.QPS = 2000
	cfg.Burst = 4000
	if *logURLs {
		cfg.WrapTransport = func(rt http.RoundTripper) http.RoundTripper { return urlLogger{rt} }
	}
	return cfg
}

func clientset() *kubernetes.Clientset {
	return kubernetes.NewForConfigOrDie(config())
}

func ensureNS(ctx context.Context, cs *kubernetes.Clientset) {
	_, err := cs.CoreV1().Namespaces().Create(ctx, &corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: *namespace}}, metav1.CreateOptions{})
	if err != nil && !apierrors.IsAlreadyExists(err) {
		panic(err)
	}
}

// freshConfigMap deletes and recreates a ConfigMap with data n=0.
func freshConfigMap(ctx context.Context, cs *kubernetes.Clientset, name string) *corev1.ConfigMap {
	_ = cs.CoreV1().ConfigMaps(*namespace).Delete(ctx, name, metav1.DeleteOptions{})
	for i := 0; i < 100; i++ {
		if _, err := cs.CoreV1().ConfigMaps(*namespace).Get(ctx, name, metav1.GetOptions{}); apierrors.IsNotFound(err) {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	cm, err := cs.CoreV1().ConfigMaps(*namespace).Create(ctx, &corev1.ConfigMap{
		ObjectMeta: metav1.ObjectMeta{Name: name},
		Data:       map[string]string{"n": "0"},
	}, metav1.CreateOptions{})
	if err != nil {
		panic(err)
	}
	return cm
}

func ms(d time.Duration) float64 { return float64(d) / float64(time.Millisecond) }

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: ctlexp wqtrace|coalesce|latency|conflict|gc|lecand [flags]")
		os.Exit(2)
	}
	cmd := os.Args[1]
	os.Args = append([]string{os.Args[0]}, os.Args[2:]...)
	switch cmd {
	case "wqtrace":
		flag.Parse()
		wqtrace(flag.Arg(0))
	case "coalesce":
		coalesceMain()
	case "latency":
		latencyMain()
	case "conflict":
		conflictMain()
	case "gc":
		gcMain()
	case "lecand":
		lecandMain()
	default:
		fmt.Fprintln(os.Stderr, "unknown command", cmd)
		os.Exit(2)
	}
}
