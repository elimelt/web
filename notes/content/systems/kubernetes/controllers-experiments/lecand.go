package main

import (
	"context"
	"flag"
	"os"
	"os/signal"
	"syscall"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/tools/leaderelection"
	"k8s.io/client-go/tools/leaderelection/resourcelock"
)

// lecandMain is one leader-election candidate on a Lease, with the
// kube-controller-manager default durations (15 s lease, 10 s renew deadline,
// 2 s retry period). It prints a line with a wall-clock timestamp when it
// starts and stops leading. SIGTERM cancels the context; with -release the
// elector then releases the lease (ReleaseOnCancel).
func lecandMain() {
	id := flag.String("id", "a", "identity")
	release := flag.Bool("release", false, "ReleaseOnCancel")
	lease := flag.Duration("lease", 15*time.Second, "lease duration")
	renew := flag.Duration("renew", 10*time.Second, "renew deadline")
	retryP := flag.Duration("retry", 2*time.Second, "retry period")
	flag.Parse()
	cs := clientset()
	ctx, cancel := context.WithCancel(context.Background())
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGTERM, syscall.SIGINT)
	go func() { <-sig; cancel() }()
	ensureNS(ctx, cs)
	lock := &resourcelock.LeaseLock{
		LeaseMeta:  metav1.ObjectMeta{Name: "lecand", Namespace: *namespace},
		Client:     cs.CoordinationV1(),
		LockConfig: resourcelock.ResourceLockConfig{Identity: *id},
	}
	stamp := func(ev string) {
		emit(map[string]any{"exp": "lecand", "id": *id, "event": ev, "unixMs": float64(time.Now().UnixNano()) / 1e6})
	}
	stamp("start")
	leaderelection.RunOrDie(ctx, leaderelection.LeaderElectionConfig{
		Lock:            lock,
		LeaseDuration:   *lease,
		RenewDeadline:   *renew,
		RetryPeriod:     *retryP,
		ReleaseOnCancel: *release,
		Callbacks: leaderelection.LeaderCallbacks{
			OnStartedLeading: func(ctx context.Context) { stamp("leading"); <-ctx.Done() },
			OnStoppedLeading: func() { stamp("stopped") },
		},
	})
	stamp("exit")
}
