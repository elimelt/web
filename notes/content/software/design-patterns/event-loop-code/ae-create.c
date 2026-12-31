//@ from valkey-io/valkey 8.1.13 src/ae.c BSD-3-Clause
//@ lines 185-207
int aeCreateFileEvent(aeEventLoop *eventLoop, int fd, int mask, aeFileProc *proc, void *clientData) {
//@ fold 186-192 Take a lock if I/O threads are used, check the descriptor
    AE_LOCK(eventLoop);
    int ret = AE_ERR;

    if (fd >= eventLoop->setsize) {
        errno = ERANGE;
        goto done;
    }
//@ end
    aeFileEvent *fe = &eventLoop->events[fd];
//@ drop 194-194 comments
    if (aeApiAddEvent(eventLoop, fd, mask) == -1) goto done;
    fe->mask |= mask;
    if (mask & AE_READABLE) fe->rfileProc = proc;
    if (mask & AE_WRITABLE) fe->wfileProc = proc;
    fe->clientData = clientData;
    if (fd > eventLoop->maxfd) eventLoop->maxfd = fd;
//@ drop 201-201 comments
//@ fold 202-206 Release the lock, return the result
    ret = AE_OK;

done:
    AE_UNLOCK(eventLoop);
    return ret;
//@ end
}
