//@ from nginx/nginx release-1.29.8 src/event/ngx_event_timer.c BSD-2-Clause
//@ lines 53-96
void
ngx_event_expire_timers(void)
{
    ngx_event_t        *ev;
    ngx_rbtree_node_t  *node, *root, *sentinel;
//@ drop 58-58 comments
    sentinel = ngx_event_timer_rbtree.sentinel;
//@ drop 60-60 comments
    for ( ;; ) {
        root = ngx_event_timer_rbtree.root;
//@ drop 63-63 comments
        if (root == sentinel) {
            return;
        }
//@ drop 67-67 comments
        node = ngx_rbtree_min(root, sentinel);
//@ drop 69-71 comments
        if ((ngx_msec_int_t) (node->key - ngx_current_msec) > 0) {
            return;
        }
//@ drop 75-75 comments
        ev = ngx_rbtree_data(node, ngx_event_t, timer);
//@ drop 77-81 debugging output
        ngx_rbtree_delete(&ngx_event_timer_rbtree, &ev->timer);
//@ drop 83-89 debugging code
        ev->timer_set = 0;
//@ drop 91-91 comments
        ev->timedout = 1;
//@ drop 93-93 comments
        ev->handler(ev);
    }
}
