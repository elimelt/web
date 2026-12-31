//@ from golang/go go1.27.5 src/image/png/reader.go BSD-3-Clause
//@ lines 1052-1054
func init() {
	image.RegisterFormat("png", pngHeader, Decode, DecodeConfig)
}
