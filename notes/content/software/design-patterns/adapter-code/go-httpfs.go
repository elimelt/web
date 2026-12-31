//@ from golang/go go1.27.5 src/net/http/fs.go BSD-3-Clause
//@ lines 887-923
type ioFS struct {
	fsys fs.FS
}
//@ drop 890-890 comments
type ioFile struct {
	file fs.File
}
//@ drop 894-894 comments
func (f ioFS) Open(name string) (File, error) {
//@ fold 896-900 Remove the slash at the start of the path
	if name == "/" {
		name = "."
	} else {
		name = strings.TrimPrefix(name, "/")
	}
//@ end
	file, err := f.fsys.Open(name)
	if err != nil {
//@ fold 903-905 Return "does not exist" for a path below a file
		return nil, mapOpenError(err, name, '/', func(path string) (fs.FileInfo, error) {
			return fs.Stat(f.fsys, path)
		})
//@ end
	}
	return ioFile{file}, nil
}
//@ drop 909-909 comments
func (f ioFile) Close() error               { return f.file.Close() }
func (f ioFile) Read(b []byte) (int, error) { return f.file.Read(b) }
func (f ioFile) Stat() (fs.FileInfo, error) { return f.file.Stat() }
//@ drop 913-913 comments
var errMissingSeek = errors.New("io.File missing Seek method")
//@ drop 915-916 an error for directories
func (f ioFile) Seek(offset int64, whence int) (int64, error) {
	s, ok := f.file.(io.Seeker)
	if !ok {
		return 0, errMissingSeek
	}
	return s.Seek(offset, whence)
}
