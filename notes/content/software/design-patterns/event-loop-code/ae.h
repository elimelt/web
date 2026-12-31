//@ from valkey-io/valkey 8.1.13 src/ae.h BSD-3-Clause
//@ lines 69-69
typedef void aeFileProc(struct aeEventLoop *eventLoop, int fd, void *clientData, int mask);
//@ lines 77-82
typedef struct aeFileEvent {
    int mask; /* one of AE_(READABLE|WRITABLE|BARRIER) */
    aeFileProc *rfileProc;
    aeFileProc *wfileProc;
    void *clientData;
} aeFileEvent;
