package main

import (
	"testing"
	"time"
)

const ms = time.Millisecond

// A queue whose single worker is busy, with a clock the test moves by hand.
func full(start time.Time) *queued {
	q := newQueued(1, 0, 5*ms, 100*ms)
	q.busy, q.lastEmpty = 1, start
	return q
}

func (p *queued) join(at time.Time) *waiter {
	w := &waiter{enq: at, done: make(chan bool, 1)}
	p.q.PushBack(w)
	return w
}

// free ends the running request at `at` and lets the queue move.
func (p *queued) free(at time.Time) {
	p.busy--
	p.dispatch(at)
}

func TestShortQueueToleratesABurst(t *testing.T) {
	t0 := time.Now()
	q := full(t0)
	w := q.join(t0.Add(1 * ms))
	q.free(t0.Add(90 * ms)) // waited 89 ms, but the queue was empty 90 ms ago
	if !<-w.done {
		t.Fatal("shed a request within the 100 ms allowed after an empty queue")
	}
}

func TestStandingQueueShedsWhatWaitedLongerThanTarget(t *testing.T) {
	t0 := time.Now()
	q := full(t0)
	old := q.join(t0.Add(50 * ms))
	fresh := q.join(t0.Add(117 * ms))
	next := q.join(t0.Add(118 * ms))
	q.free(t0.Add(120 * ms)) // not empty for 120 ms: 5 ms is now the most
	if <-old.done {
		t.Fatal("served a request that had waited 70 ms in a standing queue")
	}
	if !<-fresh.done {
		t.Fatal("shed a request that had waited 3 ms")
	}
	if len(next.done) != 0 || q.busy != 1 {
		t.Fatal("more than one request got the only worker")
	}
}

func TestEmptyingTheQueueRestartsTheClock(t *testing.T) {
	t0 := time.Now()
	q := full(t0)
	q.join(t0.Add(119 * ms))
	q.free(t0.Add(120 * ms))
	w := q.join(t0.Add(121 * ms))
	q.free(t0.Add(180 * ms)) // waited 59 ms, 60 ms after the queue was empty
	if !<-w.done {
		t.Fatal("the 100 ms allowance did not start again")
	}
}

func TestQueueBoundedByCountOnlyWaitsForever(t *testing.T) {
	t0 := time.Now()
	q := newQueued(1, 1000, forever, forever)
	q.busy, q.lastEmpty = 1, t0
	w := q.join(t0.Add(1 * ms))
	q.free(t0.Add(time.Hour))
	if !<-w.done {
		t.Fatal("shed a request although only the length is limited")
	}
}
