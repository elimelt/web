//@ from valkey-io/valkey 8.1.13 src/ae.c BSD-3-Clause
//@ lines 414-519
int aeProcessEvents(aeEventLoop *eventLoop, int flags) {
//@ fold 415-418 Variables, return if there is nothing to do
    int processed = 0, numevents;

    /* Nothing to do? return ASAP */
    if (!(flags & AE_TIME_EVENTS) && !(flags & AE_FILE_EVENTS)) return 0;
//@ end
//@ drop 419-423 comments
    if (eventLoop->maxfd != -1 || ((flags & AE_TIME_EVENTS) && !(flags & AE_DONT_WAIT))) {
//@ fold 425-427 Variables for the time limit
        int j;
        struct timeval tv, *tvp = NULL; /* NULL means infinite wait. */
        int64_t usUntilTimer;
//@ end
//@ drop 428-428 comments
        if (eventLoop->beforesleep != NULL && (flags & AE_CALL_BEFORE_SLEEP)) eventLoop->beforesleep(eventLoop);
//@ drop 430-430 comments
        if (eventLoop->custompoll != NULL) {
            numevents = eventLoop->custompoll(eventLoop);
        } else {
//@ fold 434-449 Wait at most until the first timer is due
            /* The eventLoop->flags may be changed inside beforesleep.
             * So we should check it after beforesleep be called. At the same time,
             * the parameter flags always should have the highest priority.
             * That is to say, once the parameter flag is set to AE_DONT_WAIT,
             * no matter what value eventLoop->flags is set to, we should ignore it. */
            if ((flags & AE_DONT_WAIT) || (eventLoop->flags & AE_DONT_WAIT)) {
                tv.tv_sec = tv.tv_usec = 0;
                tvp = &tv;
            } else if (flags & AE_TIME_EVENTS) {
                usUntilTimer = usUntilEarliestTimer(eventLoop);
                if (usUntilTimer >= 0) {
                    tv.tv_sec = usUntilTimer / 1000000;
                    tv.tv_usec = usUntilTimer % 1000000;
                    tvp = &tv;
                }
            }
//@ end
//@ drop 450-451 comments
            numevents = aeApiPoll(eventLoop, tvp);
        }
//@ drop 454-454 comments
//@ fold 455-461 Call the hook after the wait
        /* Don't process file events if not requested. */
        if (!(flags & AE_FILE_EVENTS)) {
            numevents = 0;
        }

        /* After sleep callback. */
        if (eventLoop->aftersleep != NULL && flags & AE_CALL_AFTER_SLEEP) eventLoop->aftersleep(eventLoop, numevents);
//@ end
//@ drop 462-462 comments
        for (j = 0; j < numevents; j++) {
            int fd = eventLoop->fired[j].fd;
            aeFileEvent *fe = &eventLoop->events[fd];
            int mask = eventLoop->fired[j].mask;
//@ fold 467-467 Count the calls
            int fired = 0; /* Number of events fired for current fd. */
//@ end
//@ drop 468-487 comments and a flag that reverses the order of the two calls
            if (!invert && fe->mask & mask & AE_READABLE) {
                fe->rfileProc(eventLoop, fd, fe->clientData, mask);
//@ fold 490-491 Count, and reload in case the array was reallocated
                fired++;
                fe = &eventLoop->events[fd]; /* Refresh in case of resize. */
//@ end
            }
//@ drop 493-494 comments
            if (fe->mask & mask & AE_WRITABLE) {
                if (!fired || fe->wfileProc != fe->rfileProc) {
                    fe->wfileProc(eventLoop, fd, fe->clientData, mask);
                    fired++;
                }
            }
//@ drop 501-501 comments
//@ fold 502-510 The other order: write before read
            /* If we have to invert the call, fire the readable event now
             * after the writable one. */
            if (invert) {
                fe = &eventLoop->events[fd]; /* Refresh in case of resize. */
                if ((fe->mask & mask & AE_READABLE) && (!fired || fe->wfileProc != fe->rfileProc)) {
                    fe->rfileProc(eventLoop, fd, fe->clientData, mask);
                    fired++;
                }
            }
//@ end
//@ drop 511-511 comments
            processed++;
        }
    }
//@ drop 515-515 comments
    if (flags & AE_TIME_EVENTS) processed += processTimeEvents(eventLoop);
//@ drop 517-517 comments
    return processed; /* return the number of processed file/time events */
}
