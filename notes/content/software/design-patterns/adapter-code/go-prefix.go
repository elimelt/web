//@ from golang/go go1.27.5 src/net/http/server.go BSD-3-Clause
//@ lines 2410-2429
func StripPrefix(prefix string, h Handler) Handler {
//@ fold 2411-2413 Without a prefix, return the handler itself
	if prefix == "" {
		return h
	}
//@ end
	return HandlerFunc(func(w ResponseWriter, r *Request) {
		p := strings.TrimPrefix(r.URL.Path, prefix)
		rp := strings.TrimPrefix(r.URL.RawPath, prefix)
		if len(p) < len(r.URL.Path) && (r.URL.RawPath == "" || len(rp) < len(r.URL.RawPath)) {
//@ fold 2418-2423 Copy the request with the shorter path
			r2 := new(Request)
			*r2 = *r
			r2.URL = new(url.URL)
			*r2.URL = *r.URL
			r2.URL.Path = p
			r2.URL.RawPath = rp
//@ end
			h.ServeHTTP(w, r2)
		} else {
			NotFound(w, r)
		}
	})
}
