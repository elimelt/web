//@ from nginx/nginx release-1.29.8 src/event/modules/ngx_epoll_module.c BSD-2-Clause
//@ lines 836-936
    for (i = 0; i < events; i++) {
        c = event_list[i].data.ptr;
//@ drop 838-838 comments
        instance = (uintptr_t) c & 1;
        c = (ngx_connection_t *) ((uintptr_t) c & (uintptr_t) ~1);
//@ drop 841-841 comments
        rev = c->read;
//@ drop 843-843 comments
        if (c->fd == -1 || rev->instance != instance) {
//@ drop 845-852 a comment and debugging output
            continue;
        }
//@ drop 855-855 comments
        revents = event_list[i].events;
//@ drop 857-861 debugging output
//@ fold 862-873 Treat an error as readable and writable
        if (revents & (EPOLLERR|EPOLLHUP)) {
            ngx_log_debug2(NGX_LOG_DEBUG_EVENT, cycle->log, 0,
                           "epoll_wait() error on fd:%d ev:%04XD",
                           c->fd, revents);

            /*
             * if the error events were returned, add EPOLLIN and EPOLLOUT
             * to handle the events at least in one active handler
             */

            revents |= EPOLLIN|EPOLLOUT;
        }
//@ end
//@ drop 874-882 code that is switched off
        if ((revents & EPOLLIN) && rev->active) {
//@ drop 884-884 comments
//@ fold 885-889 Note that the other side has closed the connection
#if (NGX_HAVE_EPOLLRDHUP)
            if (revents & EPOLLRDHUP) {
                rev->pending_eof = 1;
            }
#endif
//@ end
//@ drop 890-890 comments
            rev->ready = 1;
            rev->available = -1;
//@ drop 893-893 comments
            if (flags & NGX_POST_EVENTS) {
                queue = rev->accept ? &ngx_posted_accept_events
                                    : &ngx_posted_events;
//@ drop 897-897 comments
                ngx_post_event(rev, queue);
//@ drop 899-899 comments
            } else {
                rev->handler(rev);
            }
        }
//@ drop 904-904 comments
//@ fold 905-932 The same for writing
        wev = c->write;

        if ((revents & EPOLLOUT) && wev->active) {

            if (c->fd == -1 || wev->instance != instance) {

                /*
                 * the stale event from a file descriptor
                 * that was just closed in this iteration
                 */

                ngx_log_debug1(NGX_LOG_DEBUG_EVENT, cycle->log, 0,
                               "epoll: stale event %p", c);
                continue;
            }

            wev->ready = 1;
#if (NGX_THREADS)
            wev->complete = 1;
#endif

            if (flags & NGX_POST_EVENTS) {
                ngx_post_event(wev, &ngx_posted_events);

            } else {
                wev->handler(wev);
            }
        }
//@ end
    }
//@ drop 934-934 comments
    return NGX_OK;
}
