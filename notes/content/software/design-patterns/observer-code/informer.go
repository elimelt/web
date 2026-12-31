//@ from kubernetes/client-go v0.37.0 tools/cache/shared_informer.go Apache-2.0
//@ lines 1236-1260
func (p *sharedProcessor) distribute(obj interface{}, sync bool) {
	p.listenersLock.RLock()
	defer p.listenersLock.RUnlock()

//@ drop 1240-1243 comments
//@ fold 1244-1246 Wait until all listeners have started
	for !p.listenersStarted && len(p.listeners) > 0 {
		p.listenersRCond.Wait()
	}
//@ end
//@ drop 1247-1247 comments
	for listener, isSyncing := range p.listeners {
		switch {
		case !sync:
			// non-sync messages are delivered to every listener
			listener.add(obj)
//@ fold 1253-1255 A periodic resync goes only to the listeners that asked for it
		case isSyncing:
			// sync messages are delivered to every syncing listener
			listener.add(obj)
//@ end
//@ fold 1256-1257 Skip the others
		default:
			// skipping a sync obj for a non-syncing listener
//@ end
		}
	}
}
//@ lines 1444-1476
func (p *processorListener) pop() {
//@ fold 1445-1447 On return, tell the other goroutines to stop
	defer utilruntime.HandleCrashWithLogger(p.logger)
	defer close(p.nextCh) // Tell .run() to stop
	defer close(p.done)   // Tell .watchSynced() to stop
//@ end
//@ drop 1448-1448 comments
	var nextCh chan<- interface{}
	var notification interface{}
	for {
		select {
		case nextCh <- notification:
//@ drop 1454-1454 comments
			var ok bool
			notification, ok = p.pendingNotifications.ReadOne()
			if ok {
				p.pendingNotificationsLength.Add(-1)
			} else { // Nothing to pop
				nextCh = nil // Disable this select case
			}
		case notificationToAdd, ok := <-p.addCh:
			if !ok {
				return
			}
			if notification == nil { // No notification to pop (and pendingNotifications is empty)
//@ drop 1467-1467 comments
				notification = notificationToAdd
				nextCh = p.nextCh
			} else { // There is already a notification waiting to be dispatched
				p.pendingNotifications.WriteOne(notificationToAdd)
				p.pendingNotificationsLength.Add(1)
			}
		}
	}
}
//@ lines 1478-1521
func (p *processorListener) run() {
//@ fold 1479-1486 What happens after a panic in the handler
	defer close(p.runFinished)
	// this call blocks until the channel is closed.  When a panic happens during the notification
	// we will catch it, **the offending item will be skipped!**, and after a short delay (one second)
	// the next notification will be attempted. This is usually better than the alternative of never
	// delivering again.
	//
	// This only applies if utilruntime is configured to not panic, which is not the default.
	sleepAfterCrash := false
//@ end
	for next := range p.nextCh {
//@ fold 1488-1491 Pause after a panic
		if sleepAfterCrash {
			// Sleep before processing the next item.
			time.Sleep(time.Second)
		}
//@ end
		func() {
//@ fold 1493-1503 Recover from a panic, trace long queues
			// Gets reset below, but only if we get that far.
			sleepAfterCrash = true
			defer utilruntime.HandleCrashWithLogger(p.logger)
			pendingNotifications := p.pendingNotificationsLength.Load()
			if pendingNotifications > initialBufferSize {
				trace := utiltrace.New("processorListener handler",
					utiltrace.Field{Key: "handler", Value: p.handlerName},
					utiltrace.Field{Key: "pendingNotifications", Value: pendingNotifications},
				)
				defer trace.LogIfLong(100 * time.Millisecond)
			}
//@ end
//@ drop 1504-1504 comments
			switch notification := next.(type) {
			case updateNotification:
				p.handler.OnUpdate(notification.oldObj, notification.newObj)
			case addNotification:
				p.handler.OnAdd(notification.newObj, notification.isInInitialList)
//@ fold 1510-1512 Count the objects of the initial list
				if notification.isInInitialList {
					p.syncTracker.Finished()
				}
//@ end
			case deleteNotification:
				p.handler.OnDelete(notification.oldObj)
//@ fold 1515-1516 Report an unknown type
			default:
				utilruntime.HandleErrorWithLogger(p.logger, nil, "unrecognized notification", "notificationType", fmt.Sprintf("%T", next))
//@ end
			}
			sleepAfterCrash = false
		}()
	}
}
