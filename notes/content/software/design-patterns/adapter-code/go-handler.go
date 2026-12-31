//@ from golang/go go1.27.5 src/net/http/server.go BSD-3-Clause
//@ lines 89-91
type Handler interface {
	ServeHTTP(ResponseWriter, *Request)
}
//@ lines 2358-2363
type HandlerFunc func(ResponseWriter, *Request)
//@ drop 2359-2360 comments
func (f HandlerFunc) ServeHTTP(w ResponseWriter, r *Request) {
	f(w, r)
}
//@ lines 2398-2402
func NotFound(w ResponseWriter, r *Request) { Error(w, "404 page not found", StatusNotFound) }
//@ drop 2399-2401 comments
func NotFoundHandler() Handler { return HandlerFunc(NotFound) }
