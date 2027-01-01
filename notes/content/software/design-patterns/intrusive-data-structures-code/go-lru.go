//@ from golang/go go1.27.5 src/net/http/transport.go BSD-3-Clause
//@ lines 3456-3472
type connLRU struct {
	ll *list.List // list.Element.Value type is of *persistConn
	m  map[*persistConn]*list.Element
}
//@ drop 3460-3461 comments
func (cl *connLRU) add(pc *persistConn) {
//@ fold 3463-3466 Create the list and the map on first use
	if cl.ll == nil {
		cl.ll = list.New()
		cl.m = make(map[*persistConn]*list.Element)
	}
//@ end
	ele := cl.ll.PushFront(pc)
	if _, ok := cl.m[pc]; ok {
		panic("persistConn was already in LRU")
	}
	cl.m[pc] = ele
}
//@ lines 3482-3488
//@ drop 3482-3482 comments
func (cl *connLRU) remove(pc *persistConn) {
	if ele, ok := cl.m[pc]; ok {
		cl.ll.Remove(ele)
		delete(cl.m, pc)
	}
}
