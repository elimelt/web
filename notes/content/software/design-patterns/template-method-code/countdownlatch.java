//@ from openjdk/jdk jdk-26-ga src/java.base/share/classes/java/util/concurrent/CountDownLatch.java GPL-2.0-with-classpath-exception
//@ lines 160-186
private static final class Sync extends AbstractQueuedSynchronizer {
//@ drop 161-162 a version number for serialization
    Sync(int count) {
        setState(count);
    }
//@ drop 166-170 a getter for the count
    protected int tryAcquireShared(int acquires) {
        return (getState() == 0) ? 1 : -1;
    }

    protected boolean tryReleaseShared(int releases) {
        // Decrement count; signal when transition to zero
        for (;;) {
            int c = getState();
            if (c == 0)
                return false;
            int nextc = c - 1;
            if (compareAndSetState(c, nextc))
                return nextc == 0;
        }
    }
}
//@ lines 229-231
public void await() throws InterruptedException {
    sync.acquireSharedInterruptibly(1);
}
//@ lines 289-291
public void countDown() {
    sync.releaseShared(1);
}
