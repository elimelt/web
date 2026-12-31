//@ from nginx/nginx release-1.29.8 src/event/modules/ngx_epoll_module.c BSD-2-Clause
//@ lines 836-854
for (i = 0; i < events; i++) {
    c = event_list[i].data.ptr;
//@ drop 838-838 comments
    instance = (uintptr_t) c & 1;
    c = (ngx_connection_t *) ((uintptr_t) c & (uintptr_t) ~1);
//@ drop 841-841 comments
    rev = c->read;
//@ drop 843-843 comments
    if (c->fd == -1 || rev->instance != instance) {
//@ drop 845-845 comments
//@ drop 846-852 a comment and a debug message
        continue;
    }
