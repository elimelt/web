//@ from golang/go go1.27.5 src/go/ast/walk.go BSD-3-Clause
//@ lines 15-17
type Visitor interface {
	Visit(node Node) (w Visitor)
}
//@ lines 33-356
func Walk(v Visitor, node Node) {
	if v = v.Visit(node); v == nil {
		return
	}
//@ drop 37-40 comments
	switch n := node.(type) {
//@ cut 42-212 Cases for other types of node
	case *IfStmt:
		if n.Init != nil {
			Walk(v, n.Init)
		}
		Walk(v, n.Cond)
		Walk(v, n.Body)
		if n.Else != nil {
			Walk(v, n.Else)
		}

//@ cut 223-350 Cases for other types of node
	default:
		panic(fmt.Sprintf("ast.Walk: unexpected node type %T", n))
	}
//@ drop 354-354 comments
	v.Visit(nil)
}
