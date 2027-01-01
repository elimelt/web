//@ from golang/go go1.27.5 src/bufio/scan.go BSD-3-Clause
//@ lines 358-372
func ScanLines(data []byte, atEOF bool) (advance int, token []byte, err error) {
	if atEOF && len(data) == 0 {
		return 0, nil, nil
	}
	if i := bytes.IndexByte(data, '\n'); i >= 0 {
//@ drop 363-363 comments
		return i + 1, dropCR(data[0:i]), nil
	}
//@ drop 366-366 comments
	if atEOF {
		return len(data), dropCR(data), nil
	}
//@ drop 370-370 comments
	return 0, nil, nil
}
