//@ from golang/go go1.27.5 src/slices/iter.go BSD-3-Clause
//@ lines 97-114
func Chunk[Slice ~[]E, E any](s Slice, n int) iter.Seq[Slice] {
//@ fold 98-100 Check the size
	if n < 1 {
		panic("cannot be less than 1")
	}
//@ end

	return func(yield func(Slice) bool) {
		for i := 0; i < len(s); i += n {
//@ drop 104-104 comments
			end := min(n, len(s[i:]))
//@ drop 106-108 comments
			if !yield(s[i : i+end : i+end]) {
				return
			}
		}
	}
}
