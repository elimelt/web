//@ from nginx/nginx release-1.29.8 src/core/ngx_connection.c BSD-2-Clause
//@ lines 1206-1269
ngx_connection_t *
ngx_get_connection(ngx_socket_t s, ngx_log_t *log)
{
//@ fold 1209-1221 Variables, and a check of the descriptor
    ngx_uint_t         instance;
    ngx_event_t       *rev, *wev;
    ngx_connection_t  *c;

    /* disable warning: Win32 SOCKET is u_int while UNIX socket is int */

    if (ngx_cycle->files && (ngx_uint_t) s >= ngx_cycle->files_n) {
        ngx_log_error(NGX_LOG_ALERT, log, 0,
                      "the new socket has number %d, "
                      "but only %ui files are available",
                      s, ngx_cycle->files_n);
        return NULL;
    }
//@ end

    ngx_drain_connections((ngx_cycle_t *) ngx_cycle);
//@ drop 1224-1224 comments
    c = ngx_cycle->free_connections;

    if (c == NULL) {
//@ fold 1228-1232 Log an error and fail
        ngx_log_error(NGX_LOG_ALERT, log, 0,
                      "%ui worker_connections are not enough",
                      ngx_cycle->connection_n);

        return NULL;
//@ end
    }
//@ drop 1234-1234 comments
    ngx_cycle->free_connections = c->data;
    ngx_cycle->free_connection_n--;
//@ drop 1237-1237 comments
//@ fold 1238-1240 Enter the connection in an index by descriptor
    if (ngx_cycle->files && ngx_cycle->files[s] == NULL) {
        ngx_cycle->files[s] = c;
    }
//@ end
//@ drop 1241-1241 comments
    rev = c->read;
    wev = c->write;
//@ drop 1244-1244 comments
    ngx_memzero(c, sizeof(ngx_connection_t));

//@ fold 1247-1250 Put back what must stay, and set the descriptor
    c->read = rev;
    c->write = wev;
    c->fd = s;
    c->log = log;
//@ end
//@ drop 1251-1251 comments
    instance = rev->instance;
//@ drop 1253-1253 comments
    ngx_memzero(rev, sizeof(ngx_event_t));
    ngx_memzero(wev, sizeof(ngx_event_t));
//@ drop 1256-1256 comments
    rev->instance = !instance;
    wev->instance = !instance;

//@ fold 1260-1266 Fill in the other fields
    rev->index = NGX_INVALID_INDEX;
    wev->index = NGX_INVALID_INDEX;

    rev->data = c;
    wev->data = c;

    wev->write = 1;
//@ end
//@ drop 1267-1267 comments
    return c;
}
