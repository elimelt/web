//@ from golang/go go1.27.5 src/bufio/bufio.go BSD-3-Clause
//@ lines 216-263
func (b *Reader) Read(p []byte) (n int, err error) {
	n = len(p)
//@ fold 218-223 A read of zero bytes returns at once
	if n == 0 {
		if b.Buffered() > 0 {
			return 0, nil
		}
		return 0, b.readErr()
	}
//@ end
	if b.r == b.w {
//@ fold 225-227 Return an error that the last read left behind
		if b.err != nil {
			return 0, b.readErr()
		}
//@ end
		if len(p) >= len(b.buf) {
//@ drop 229-230 comments
			n, b.err = b.rd.Read(p)
//@ fold 232-238 Check the count, and keep the last byte for UnreadByte
			if n < 0 {
				panic(errNegativeRead)
			}
			if n > 0 {
				b.lastByte = int(p[n-1])
				b.lastRuneSize = -1
			}
//@ end
			return n, b.readErr()
		}
//@ drop 241-242 comments
		b.r = 0
		b.w = 0
		n, b.err = b.rd.Read(b.buf)
//@ fold 246-251 Check the count, and return if nothing was read
		if n < 0 {
			panic(errNegativeRead)
		}
		if n == 0 {
			return 0, b.readErr()
		}
//@ end
		b.w += n
	}
//@ drop 254-257 comments
	n = copy(p, b.buf[b.r:b.w])
	b.r += n
//@ fold 260-261 Keep the last byte for UnreadByte
	b.lastByte = int(b.buf[b.r-1])
	b.lastRuneSize = -1
//@ end
	return n, nil
}
