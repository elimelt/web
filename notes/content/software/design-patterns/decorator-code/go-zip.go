//@ from golang/go go1.27.5 src/archive/zip/writer.go BSD-3-Clause
//@ lines 701-710
type countWriter struct {
	w     io.Writer
	count int64
}

func (w *countWriter) Write(p []byte) (int, error) {
	n, err := w.w.Write(p)
	w.count += int64(n)
	return n, err
}
//@ lines 380-394
fw = &fileWriter{
	zipw:      w.cw,
	compCount: &countWriter{w: w.cw},
	crc32:     crc32.NewIEEE(),
}
//@ fold 385-388 Look up the compression method
comp := w.compressor(fh.Method)
if comp == nil {
	return nil, ErrAlgorithm
}
//@ end
var err error
fw.comp, err = comp(fw.compCount)
//@ fold 391-393 Return an error
if err != nil {
	return nil, err
}
//@ end
fw.rawCount = &countWriter{w: fw.comp}
