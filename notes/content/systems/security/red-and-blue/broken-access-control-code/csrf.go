switch req.Header.Get("Sec-Fetch-Site") {
case "":
	// No Sec-Fetch-Site header is present.
	// Fallthrough to check the Origin header.
case "same-origin", "none":
	return nil
default:
	if c.isRequestExempt(req) {
		return nil
	}
	return errCrossOriginRequest
}

origin := req.Header.Get("Origin")
if origin == "" {
	// Neither Sec-Fetch-Site nor Origin headers are present.
	// Either the request is same-origin or not a browser request.
	return nil
}

if o, err := url.Parse(origin); err == nil && o.Host == req.Host {
	// The Origin header matches the Host header. Note that the Host header
	// doesn't include the scheme, so we don't know if this might be an
	// HTTP→HTTPS cross-origin request. We fail open, since all modern
	// browsers support Sec-Fetch-Site since 2023, and running an older
	// browser makes a clear security trade-off already. Sites can mitigate
	// this with HTTP Strict Transport Security (HSTS).
	return nil
}
