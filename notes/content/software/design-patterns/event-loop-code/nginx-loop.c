//@ from nginx/nginx release-1.29.8 src/event/ngx_event.c BSD-2-Clause
//@ lines 194-264
void
ngx_process_events_and_timers(ngx_cycle_t *cycle)
{
    ngx_uint_t  flags;
    ngx_msec_t  timer, delta;
//@ drop 199-199 comments
//@ fold 200-204 Another way to keep time, if configured
    if (ngx_timer_resolution) {
        timer = NGX_TIMER_INFINITE;
        flags = 0;

    } else {
//@ end
        timer = ngx_event_find_timer();
        flags = NGX_UPDATE_TIME;
//@ drop 207-207 comments
//@ fold 208-239 If enabled, compete with other processes for new connections
#if (NGX_WIN32)

        /* handle signals from master in case of network inactivity */

        if (timer == NGX_TIMER_INFINITE || timer > 500) {
            timer = 500;
        }

#endif
    }

    if (ngx_use_accept_mutex) {
        if (ngx_accept_disabled > 0) {
            ngx_accept_disabled--;

        } else {
            if (ngx_trylock_accept_mutex(cycle) == NGX_ERROR) {
                return;
            }

            if (ngx_accept_mutex_held) {
                flags |= NGX_POST_EVENTS;

            } else {
                if (timer == NGX_TIMER_INFINITE
                    || timer > ngx_accept_mutex_delay)
                {
                    timer = ngx_accept_mutex_delay;
                }
            }
        }
    }
//@ end
//@ drop 240-240 comments
    if (!ngx_queue_empty(&ngx_posted_next_events)) {
        ngx_event_move_posted_next(cycle);
        timer = 0;
    }
//@ drop 245-247 variables for debugging output
    (void) ngx_process_events(cycle, timer, flags);
//@ drop 249-254 debugging output
    ngx_event_process_posted(cycle, &ngx_posted_accept_events);
//@ drop 256-256 comments
//@ fold 257-259 Let another process accept connections
    if (ngx_accept_mutex_held) {
        ngx_shmtx_unlock(&ngx_accept_mutex);
    }
//@ end
//@ drop 260-260 comments
    ngx_event_expire_timers();
//@ drop 262-262 comments
    ngx_event_process_posted(cycle, &ngx_posted_events);
}
