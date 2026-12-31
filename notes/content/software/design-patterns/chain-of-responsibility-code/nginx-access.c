//@ from nginx/nginx release-1.29.8 src/http/ngx_http_core_module.c BSD-2-Clause
//@ lines 1108-1173
ngx_int_t
ngx_http_core_access_phase(ngx_http_request_t *r, ngx_http_phase_handler_t *ph)
{
//@ fold 1111-1121 Skip subrequests, and write a debugging message
    ngx_int_t                  rc;
    ngx_table_elt_t           *h;
    ngx_http_core_loc_conf_t  *clcf;

    if (r != r->main) {
        r->phase_handler = ph->next;
        return NGX_AGAIN;
    }

    ngx_log_debug1(NGX_LOG_DEBUG_HTTP, r->connection->log, 0,
                   "access phase: %ui", r->phase_handler);
//@ end

    rc = ph->handler(r);

    if (rc == NGX_DECLINED) {
        r->phase_handler++;
        return NGX_AGAIN;
    }
//@ drop 1129-1129 comments
    if (rc == NGX_AGAIN || rc == NGX_DONE) {
        return NGX_OK;
    }
//@ drop 1133-1133 comments
    clcf = ngx_http_get_module_loc_conf(r, ngx_http_core_module);
//@ drop 1135-1135 comments
    if (clcf->satisfy == NGX_HTTP_SATISFY_ALL) {
//@ drop 1137-1137 comments
        if (rc == NGX_OK) {
            r->phase_handler++;
            return NGX_AGAIN;
        }
//@ drop 1142-1142 comments
    } else {
        if (rc == NGX_OK) {
//@ fold 1145-1149 Forget earlier refusals
            r->access_code = 0;

            for (h = r->headers_out.www_authenticate; h; h = h->next) {
                h->hash = 0;
            }
//@ end

            r->phase_handler = ph->next;
            return NGX_AGAIN;
        }
//@ drop 1154-1154 comments
        if (rc == NGX_HTTP_FORBIDDEN || rc == NGX_HTTP_UNAUTHORIZED) {
//@ fold 1156-1158 Remember the refusal for the end of the phase
            if (r->access_code != NGX_HTTP_UNAUTHORIZED) {
                r->access_code = rc;
            }
//@ end

            r->phase_handler++;
            return NGX_AGAIN;
        }
    }
//@ drop 1164-1166 comments
//@ fold 1167-1169 Answer a missing or wrong password, after a delay if one is configured
    if (rc == NGX_HTTP_UNAUTHORIZED) {
        return ngx_http_core_auth_delay(r);
    }
//@ end

    ngx_http_finalize_request(r, rc);
    return NGX_OK;
}
