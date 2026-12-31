//@ from golang/go go1.27.5 src/strings/builder.go BSD-3-Clause
//@ lines 17-48
type Builder struct {
	addr *Builder // of receiver, to detect copies by value
//@ drop 19-22 comments
	buf []byte
}
//@ drop 25-31 comments
func (b *Builder) copyCheck() {
	if b.addr == nil {
//@ drop 34-38 comments
		b.addr = (*Builder)(abi.NoEscape(unsafe.Pointer(b)))
	} else if b.addr != b {
		panic("strings: illegal use of non-zero Builder copied by value")
	}
}
//@ drop 44-45 comments
func (b *Builder) String() string {
	return unsafe.String(unsafe.SliceData(b.buf), len(b.buf))
}
//@ lines 112-116
func (b *Builder) WriteString(s string) (int, error) {
	b.copyCheck()
	b.buf = append(b.buf, s...)
	return len(s), nil
}
