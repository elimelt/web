//@ from golang/go go1.27.5 src/unique/handle.go BSD-3-Clause
//@ lines 20-22
type Handle[T comparable] struct {
	value *T
}
//@ lines 33-53
func Make[T comparable](value T) Handle[T] {
//@ fold 34-44 Find the table for the type T, with a shortcut for empty types
	// Find the map for type T.
	typ := abi.TypeFor[T]()
	if typ.Size() == 0 {
		return Handle[T]{(*T)(unsafe.Pointer(&zero))}
	}
	ma, ok := uniqueMaps.Load(typ)
	if !ok {
		m := &uniqueMap[T]{canonMap: newCanonMap[T](), cloneSeq: makeCloneSeq(typ)}
		ma, _ = uniqueMaps.LoadOrStore(typ, m)
	}
	m := ma.(*uniqueMap[T])
//@ end
//@ drop 45-46 comments
	ptr := m.Load(value)
	if ptr == nil {
//@ drop 49-49 comments
		ptr = m.LoadOrStore(clone(value, &m.cloneSeq))
	}
	return Handle[T]{ptr}
}
