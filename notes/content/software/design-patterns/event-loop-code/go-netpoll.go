//@ from golang/go go1.27.5 src/runtime/netpoll_epoll.go BSD-3-Clause
//@ lines 113-189
func netpoll(delay int64) (gList, int32) {
//@ fold 114-116 Return if nothing is being polled
	if epfd == -1 {
		return gList{}, 0
	}
//@ end
//@ fold 117-130 Convert the delay to milliseconds
	var waitms int32
	if delay < 0 {
		waitms = -1
	} else if delay == 0 {
		waitms = 0
	} else if delay < 1e6 {
		waitms = 1
	} else if delay < 1e15 {
		waitms = int32(delay / 1e6)
	} else {
		// An arbitrary cap on how long to wait for a timer.
		// 1e9 ms == ~11.5 days.
		waitms = 1e9
	}
//@ end
	var events [128]linux.EpollEvent
//@ drop 132-132 a label for repeating the call
	n, errno := linux.EpollWait(epfd, events[:], int32(len(events)), waitms)
//@ fold 134-145 Repeat the call if a signal interrupted it
	if errno != 0 {
		if errno != _EINTR {
			println("runtime: epollwait on fd", epfd, "failed with", errno)
			throw("runtime: netpoll failed")
		}
		// If a timed sleep was interrupted, just return to
		// recalculate how long we should sleep now.
		if waitms > 0 {
			return gList{}, 0
		}
		goto retry
	}
//@ end
	var toRun gList
	delta := int32(0)
	for i := int32(0); i < n; i++ {
		ev := events[i]
//@ fold 150-152 Skip an entry without events
		if ev.Events == 0 {
			continue
		}
//@ end
//@ drop 153-153 comments
		pd, tag := netpollUnpackData(&ev)
//@ fold 155-172 Another thread interrupted the wait
		// pd == nil denotes a netpollBreak eventfd.
		if pd == nil {
			if ev.Events != linux.EPOLLIN {
				println("runtime: netpoll: eventfd ready for", ev.Events)
				throw("runtime: netpoll: eventfd ready for something unexpected")
			}
			if delay != 0 {
				// netpollBreak could be picked up by a
				// nonblocking poll. Only read the 8-byte
				// integer if blocking.
				// Since EFD_SEMAPHORE was not specified,
				// the eventfd counter will be reset to 0.
				var one uint64
				read(int32(netpollEventFd), noescape(unsafe.Pointer(&one)), int32(unsafe.Sizeof(one)))
				netpollWakeSig.Store(0)
			}
			continue
		}
//@ end
//@ drop 173-173 comments
//@ fold 174-180 Is it ready to read, to write, or both?
		var mode int32
		if ev.Events&(linux.EPOLLIN|linux.EPOLLRDHUP|linux.EPOLLHUP|linux.EPOLLERR) != 0 {
			mode += 'r'
		}
		if ev.Events&(linux.EPOLLOUT|linux.EPOLLHUP|linux.EPOLLERR) != 0 {
			mode += 'w'
		}
//@ end
		if mode != 0 {
			if pd.fdseq.Load() == tag {
				pd.setEventErr(ev.Events == linux.EPOLLERR, tag)
				delta += netpollready(&toRun, pd, mode)
			}
		}
	}
	return toRun, delta
}
