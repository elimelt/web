//@ from golang/go go1.27.5 src/sync/pool.go BSD-3-Clause
//@ lines 132-159
func (p *Pool) Get() any {
//@ drop 133-135 hooks for the race detector
	l, pid := p.pin()
	x := l.private
	l.private = nil
	if x == nil {
//@ drop 140-142 comments
		x, _ = l.shared.popHead()
		if x == nil {
			x = p.getSlow(pid)
		}
	}
	runtime_procUnpin()
//@ drop 149-154 hooks for the race detector
	if x == nil && p.New != nil {
		x = p.New()
	}
	return x
}
//@ lines 100-122
func (p *Pool) Put(x any) {
//@ fold 101-103 Ignore nil
	if x == nil {
		return
	}
//@ end
//@ drop 104-111 hooks for the race detector
	l, _ := p.pin()
	if l.private == nil {
		l.private = x
	} else {
		l.shared.pushHead(x)
	}
	runtime_procUnpin()
//@ drop 119-121 hooks for the race detector
}
