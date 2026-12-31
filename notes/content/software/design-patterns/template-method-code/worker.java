//@ from openjdk/jdk jdk-26-ga src/java.base/share/classes/java/util/concurrent/ThreadPoolExecutor.java GPL-2.0-with-classpath-exception
//@ lines 1069-1106
final void runWorker(Worker w) {
//@ fold 1070-1074 Take the worker's first task
    Thread wt = Thread.currentThread();
    Runnable task = w.firstTask;
    w.firstTask = null;
    w.unlock(); // allow interrupts
    boolean completedAbruptly = true;
//@ end
    try {
        while (task != null || (task = getTask()) != null) {
            w.lock();
//@ fold 1078-1086 Pass on an interrupt if the pool is stopping
            // If pool is stopping, ensure thread is interrupted;
            // if not, ensure thread is not interrupted.  This
            // requires a recheck in second case to deal with
            // shutdownNow race while clearing interrupt
            if ((runStateAtLeast(ctl.get(), STOP) ||
                 (Thread.interrupted() &&
                  runStateAtLeast(ctl.get(), STOP))) &&
                !wt.isInterrupted())
                wt.interrupt();
//@ end
            try {
                beforeExecute(wt, task);
                try {
                    task.run();
                    afterExecute(task, null);
                } catch (Throwable ex) {
                    afterExecute(task, ex);
                    throw ex;
                }
            } finally {
                task = null;
                w.completedTasks++;
                w.unlock();
            }
        }
        completedAbruptly = false;
    } finally {
        processWorkerExit(w, completedAbruptly);
    }
}
//@ lines 1920-1920
protected void beforeExecute(Thread t, Runnable r) { }
