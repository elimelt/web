//@ from openjdk/jdk jdk-26-ga src/java.base/share/classes/java/util/concurrent/locks/AbstractQueuedSynchronizer.java GPL-2.0-with-classpath-exception
//@ lines 1135-1141
public final void acquireSharedInterruptibly(int arg)
    throws InterruptedException {
    if (Thread.interrupted() ||
        (tryAcquireShared(arg) < 0 &&
         acquire(null, arg, true, true, false, 0L) < 0))
        throw new InterruptedException();
}
//@ lines 1185-1191
public final boolean releaseShared(int arg) {
    if (tryReleaseShared(arg)) {
        signalNext(head);
        return true;
    }
    return false;
}
