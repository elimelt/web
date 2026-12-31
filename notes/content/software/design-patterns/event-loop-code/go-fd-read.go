//@ from golang/go go1.27.5 src/internal/poll/fd_unix.go BSD-3-Clause
//@ lines 141-178
func (fd *FD) Read(p []byte) (int, error) {
//@ fold 142-164 Lock out other readers, handle special cases
	if err := fd.readLock(); err != nil {
		return 0, err
	}
	defer fd.readUnlock()
	if len(p) == 0 {
		// If the caller wanted a zero byte read, return immediately
		// without trying (but after acquiring the readLock).
		// Otherwise syscall.Read returns 0, nil which looks like
		// io.EOF.
		//
		// Waiting for readability instead was proposed in
		// go.dev/cl/22031 and abandoned. Blocking would change
		// the behavior of existing callers, and the netpoller's
		// edge-triggered notifications alone cannot detect data
		// that is already buffered. See go.dev/issue/15735.
		return 0, nil
	}
	if err := fd.pd.prepareRead(fd.isFile); err != nil {
		return 0, err
	}
	if fd.IsStream && len(p) > maxRW {
		p = p[:maxRW]
	}
//@ end
	for {
		n, err := ignoringEINTRIO(syscall.Read, fd.Sysfd, p)
		if err != nil {
			n = 0
			if err == syscall.EAGAIN && fd.pd.pollable() {
				if err = fd.pd.waitRead(fd.isFile); err == nil {
					continue
				}
			}
		}
		err = fd.eofError(n, err)
		return n, err
	}
}
