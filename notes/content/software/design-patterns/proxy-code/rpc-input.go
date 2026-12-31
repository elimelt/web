//@ from golang/go go1.27.5 src/net/rpc/client.go BSD-3-Clause
//@ lines 104-169
func (client *Client) input() {
	var err error
	var response Response
	for err == nil {
//@ fold 108-112 Read the header of the next reply, and stop at an error
		response = Response{}
		err = client.codec.ReadResponseHeader(&response)
		if err != nil {
			break
		}
//@ end
		seq := response.Seq
		client.mutex.Lock()
		call := client.pending[seq]
		delete(client.pending, seq)
		client.mutex.Unlock()
//@ drop 118-118 comments
		switch {
//@ fold 120-129 A reply to a call that was withdrawn is read and ignored
		case call == nil:
			// We've got no pending call. That usually means that
			// WriteRequest partially failed, and call was already
			// removed; response is a server telling us about an
			// error reading request body. We should still attempt
			// to read error body, but there's no one to give it to.
			err = client.codec.ReadResponseBody(nil)
			if err != nil {
				err = errors.New("reading error body: " + err.Error())
			}
//@ end
		case response.Error != "":
//@ fold 131-139 An error returned by the remote method goes to the caller
			// We've got an error response. Give this to the request;
			// any subsequent requests will get the ReadResponseBody
			// error if there is one.
			call.Error = ServerError(response.Error)
			err = client.codec.ReadResponseBody(nil)
			if err != nil {
				err = errors.New("reading error body: " + err.Error())
			}
			call.done()
//@ end
		default:
			err = client.codec.ReadResponseBody(call.Reply)
			if err != nil {
				call.Error = errors.New("reading body " + err.Error())
			}
			call.done()
		}
	}
//@ drop 148-148 comments
//@ fold 149-159 Refuse new calls, and choose the error for the old ones
	client.reqMutex.Lock()
	client.mutex.Lock()
	client.shutdown = true
	closing := client.closing
	if err == io.EOF {
		if closing {
			err = ErrShutdown
		} else {
			err = io.ErrUnexpectedEOF
		}
	}
//@ end
	for _, call := range client.pending {
		call.Error = err
		call.done()
	}
//@ fold 164-168 Unlock, and log the error
	client.mutex.Unlock()
	client.reqMutex.Unlock()
	if debugLog && err != io.EOF && !closing {
		log.Println("rpc: client protocol error:", err)
	}
//@ end
}
