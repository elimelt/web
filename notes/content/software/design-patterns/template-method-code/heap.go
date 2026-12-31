//@ from golang/go go1.27.5 src/container/heap/heap.go BSD-3-Clause
//@ lines 31-35
type Interface interface {
	sort.Interface
	Push(x any) // add x as element Len()
	Pop() any   // remove and return element Len() - 1.
}
//@ lines 51-54
func Push(h Interface, x any) {
	h.Push(x)
	up(h, h.Len()-1)
}
//@ lines 59-64
func Pop(h Interface) any {
	n := h.Len() - 1
	h.Swap(0, n)
	down(h, 0, n)
	return h.Pop()
}
//@ lines 89-98
func up(h Interface, j int) {
	for {
		i := (j - 1) / 2 // parent
		if i == j || !h.Less(j, i) {
			break
		}
		h.Swap(i, j)
		j = i
	}
}
