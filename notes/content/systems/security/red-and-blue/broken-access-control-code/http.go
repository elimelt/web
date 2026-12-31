Control: func(network, ipAddr string, c syscall.RawConn) error {

// [cut]

	// in Control func, the addr was already resolved to IP:PORT format, there is no cost to do ResolveTCPAddr here
	tcpAddr, err := net.ResolveTCPAddr(network, ipAddr)

// [cut]

	// if we have an allow-list, check the allow-list first
	if !allowList.IsEmpty() {
		if !allowList.MatchHostOrIP(host, tcpAddr.IP) {
			return fmt.Errorf("%s can only call allowed HTTP servers (check your %s setting), deny '%s(%s)'", usage, allowList.SettingKeyHint, host, ipAddr)
		}
	}
	// otherwise, we always follow the blocked list
	return blockedError
},
