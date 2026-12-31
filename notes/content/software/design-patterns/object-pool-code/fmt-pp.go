//@ from golang/go go1.27.5 src/fmt/print.go BSD-3-Clause
//@ lines 140-142
var ppFree = sync.Pool{
	New: func() any { return new(pp) },
}
//@ lines 145-152
func newPrinter() *pp {
	p := ppFree.Get().(*pp)
	p.panicking = false
	p.erroring = false
	p.wrapErrs = false
	p.fmt.init(&p.buf)
	return p
}
//@ lines 155-174
func (p *pp) free() {
//@ drop 156-162 comments
	if cap(p.buf) > 64*1024 {
		p.buf = nil
	} else {
		p.buf = p.buf[:0]
	}
//@ fold 168-172 Do the same for the list of wrapped errors
	if cap(p.wrappedErrs) > 8 {
		p.wrappedErrs = nil
	}

	p.wrappedErrs = p.wrappedErrs[:0]
//@ end
	ppFree.Put(p)
}
