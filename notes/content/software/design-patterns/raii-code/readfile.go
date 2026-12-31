//@ from golang/go go1.27.5 src/os/file.go BSD-3-Clause
//@ lines 871-879
func ReadFile(name string) ([]byte, error) {
	f, err := Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	return readFileContents(statOrZero(f), f.Read)
}
