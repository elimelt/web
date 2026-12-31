//@ from golang/go go1.27.5 src/database/sql/sql.go BSD-3-Clause
//@ lines 49-64
var drivers = make(map[string]driver.Driver)
//@ drop 50-53 comments
func Register(name string, driver driver.Driver) {
	driversMu.Lock()
	defer driversMu.Unlock()
	if driver == nil {
		panic("sql: Register driver is nil")
	}
	if _, dup := drivers[name]; dup {
		panic("sql: Register called twice for driver " + name)
	}
	drivers[name] = driver
}
//@ lines 868-885
func Open(driverName, dataSourceName string) (*DB, error) {
	driversMu.RLock()
	driveri, ok := drivers[driverName]
	driversMu.RUnlock()
	if !ok {
		return nil, fmt.Errorf("sql: unknown driver %q (forgotten import?)", driverName)
	}
//@ drop 875-875 comments
//@ fold 876-882 Let the driver parse the data source name once for all connections
	if driverCtx, ok := driveri.(driver.DriverContext); ok {
		connector, err := driverCtx.OpenConnector(dataSourceName)
		if err != nil {
			return nil, err
		}
		return OpenDB(connector), nil
	}
//@ end
//@ drop 883-883 comments
	return OpenDB(dsnConnector{dsn: dataSourceName, driver: driveri}), nil
}
