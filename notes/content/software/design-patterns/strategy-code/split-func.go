//@ from golang/go go1.27.5 src/bufio/scan.go BSD-3-Clause
//@ lines 67-67
type SplitFunc func(data []byte, atEOF bool) (advance int, token []byte, err error)
//@ lines 29-41
type Scanner struct {
	r            io.Reader // The reader provided by the client.
	split        SplitFunc // The function to split the tokens.
//@ fold 32-40 The buffer, the last token and the state of the scan
	maxTokenSize int       // Maximum size of a token; modified by tests.
	token        []byte    // Last token returned by split.
	buf          []byte    // Buffer used as argument to split.
	start        int       // First non-processed byte in buf.
	end          int       // End of data in buf.
	err          error     // Sticky error.
	empties      int       // Count of successive empty tokens.
	scanCalled   bool      // Scan has been called; buffer is in use.
	done         bool      // Scan has finished.
//@ end
}
//@ lines 89-95
func NewScanner(r io.Reader) *Scanner {
	return &Scanner{
		r:            r,
		split:        ScanLines,
		maxTokenSize: MaxScanTokenSize,
	}
}
