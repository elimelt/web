//@ from nginx/nginx release-1.29.8 src/http/modules/ngx_http_not_modified_filter_module.c BSD-2-Clause
//@ lines 51-109
static ngx_http_output_header_filter_pt  ngx_http_next_header_filter;
//@ drop 52-53 comments
static ngx_int_t
ngx_http_not_modified_header_filter(ngx_http_request_t *r)
{
    if (r->headers_out.status != NGX_HTTP_OK
        || r != r->main
        || r->disable_not_modified)
    {
        return ngx_http_next_header_filter(r);
    }
//@ drop 63-63 comments
    if (r->headers_in.if_unmodified_since
        && !ngx_http_test_if_unmodified(r))
    {
        return ngx_http_filter_finalize_request(r, NULL,
                                                NGX_HTTP_PRECONDITION_FAILED);
    }
//@ drop 70-70 comments
//@ fold 71-76 The same for If-Match
    if (r->headers_in.if_match
        && !ngx_http_test_if_match(r, r->headers_in.if_match, 0))
    {
        return ngx_http_filter_finalize_request(r, NULL,
                                                NGX_HTTP_PRECONDITION_FAILED);
    }
//@ end
//@ drop 77-77 comments
    if (r->headers_in.if_modified_since || r->headers_in.if_none_match) {
//@ drop 79-79 comments
//@ fold 80-90 Pass the response on unchanged if the client's copy is out of date
        if (r->headers_in.if_modified_since
            && ngx_http_test_if_modified(r))
        {
            return ngx_http_next_header_filter(r);
        }

        if (r->headers_in.if_none_match
            && !ngx_http_test_if_match(r, r->headers_in.if_none_match, 1))
        {
            return ngx_http_next_header_filter(r);
        }
//@ end
//@ drop 91-93 comments
        r->headers_out.status = NGX_HTTP_NOT_MODIFIED;
//@ fold 95-103 Remove the headers that describe the body
        r->headers_out.status_line.len = 0;
        r->headers_out.content_type.len = 0;
        ngx_http_clear_content_length(r);
        ngx_http_clear_accept_ranges(r);

        if (r->headers_out.content_encoding) {
            r->headers_out.content_encoding->hash = 0;
            r->headers_out.content_encoding = NULL;
        }
//@ end
//@ drop 104-104 comments
        return ngx_http_next_header_filter(r);
    }
//@ drop 107-107 comments
    return ngx_http_next_header_filter(r);
}
//@ lines 259-266
static ngx_int_t
ngx_http_not_modified_filter_init(ngx_conf_t *cf)
{
    ngx_http_next_header_filter = ngx_http_top_header_filter;
    ngx_http_top_header_filter = ngx_http_not_modified_header_filter;

    return NGX_OK;
}
