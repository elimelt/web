//@ from golang/go go1.27.5 src/net/rpc/client.go BSD-3-Clause
//@ lines 71-102
func (client *Client) send(call *Call) {
	client.reqMutex.Lock()
	defer client.reqMutex.Unlock()
//@ drop 74-75 comments
	client.mutex.Lock()
//@ fold 77-82 Fail at once if the connection is closed
	if client.shutdown || client.closing {
		client.mutex.Unlock()
		call.Error = ErrShutdown
		call.done()
		return
	}
//@ end
	seq := client.seq
	client.seq++
	client.pending[seq] = call
	client.mutex.Unlock()
//@ drop 87-88 comments
	client.request.Seq = seq
	client.request.ServiceMethod = call.ServiceMethod
	err := client.codec.WriteRequest(&client.request, call.Args)
//@ fold 92-101 If the request can't be written, withdraw the call and report the error
	if err != nil {
		client.mutex.Lock()
		call = client.pending[seq]
		delete(client.pending, seq)
		client.mutex.Unlock()
		if call != nil {
			call.Error = err
			call.done()
		}
	}
//@ end
}
