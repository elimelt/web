//@ from golang/go go1.27.5 src/text/template/parse/lex.go BSD-3-Clause
//@ lines 109-110
// stateFn represents the state of the scanner as a function that returns the next state.
type stateFn func(*lexer) stateFn
//@ lines 226-238
func (l *lexer) nextItem() item {
	l.item = item{itemEOF, l.pos, "EOF", l.startLine}
	state := lexText
	if l.insideAction {
		state = lexInsideAction
	}
	for {
		state = state(l)
		if state == nil {
			return l.item
		}
	}
}
//@ lines 270-298
func lexText(l *lexer) stateFn {
	if x := strings.Index(l.input[l.pos:], l.leftDelim); x >= 0 {
//@ fold 272-288 Emit the text before the delimiter, if there is any
		if x > 0 {
			l.pos += Pos(x)
			// Do we trim any trailing space?
			trimLength := Pos(0)
			delimEnd := l.pos + Pos(len(l.leftDelim))
			if hasLeftTrimMarker(l.input[delimEnd:]) {
				trimLength = rightTrimLength(l.input[l.start:l.pos])
			}
			l.pos -= trimLength
			l.line += strings.Count(l.input[l.start:l.pos], "\n")
			i := l.thisItem(itemText)
			l.pos += trimLength
			l.ignore()
			if len(i.val) > 0 {
				return l.emitItem(i)
			}
		}
//@ end
		return lexLeftDelim
	}
//@ fold 291-296 Emit the text up to the end of the input, if there is any
	l.pos = Pos(len(l.input))
	// Correctly reached EOF.
	if l.pos > l.start {
		l.line += strings.Count(l.input[l.start:l.pos], "\n")
		return l.emit(itemText)
	}
//@ end
	return l.emit(itemEOF)
}
//@ lines 323-341
func lexLeftDelim(l *lexer) stateFn {
	l.pos += Pos(len(l.leftDelim))
//@ fold 325-329 Look for a trim marker
	trimSpace := hasLeftTrimMarker(l.input[l.pos:])
	afterMarker := Pos(0)
	if trimSpace {
		afterMarker = trimMarkerLen
	}
//@ end
	if strings.HasPrefix(l.input[l.pos+afterMarker:], leftComment) {
		l.pos += afterMarker
		l.ignore()
		return lexComment
	}
//@ fold 335-339 Note that the scan is inside an action
	i := l.thisItem(itemLeftDelim)
	l.insideAction = true
	l.pos += afterMarker
	l.ignore()
	l.parenDepth = 0
//@ end
	return l.emitItem(i)
}
