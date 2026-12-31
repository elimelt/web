//@ from golang/go go1.27.5 src/sync/once.go BSD-3-Clause
//@ lines 20-30
type Once struct {
//@ drop 21-21 a marker that lets go vet report copies
//@ drop 22-27 comments
	done atomic.Bool
	m    Mutex
}
//@ lines 52-80
func (o *Once) Do(f func()) {
//@ drop 53-66 comments
	if !o.done.Load() {
		// Outlined slow-path to allow inlining of the fast-path.
		o.doSlow(f)
	}
}

func (o *Once) doSlow(f func()) {
	o.m.Lock()
	defer o.m.Unlock()
	if !o.done.Load() {
		defer o.done.Store(true)
		f()
	}
}
