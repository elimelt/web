package main

// The trace that the note's figure is tested against: the same operations on
// a real kube-apiserver (with and without the watch cache) and its etcd, with
// every resourceVersion, status code and watch event recorded.

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"

	clientv3 "go.etcd.io/etcd/client/v3"
)

type ev struct {
	Type    string `json:"type"`
	Name    string `json:"name,omitempty"`
	RV      string `json:"rv,omitempty"`
	V       string `json:"v,omitempty"`
	Code    int    `json:"code,omitempty"`
	Reason  string `json:"reason,omitempty"`
	Message string `json:"message,omitempty"`
}

type step struct {
	Step    string         `json:"step"`
	Op      string         `json:"op"`
	Server  string         `json:"server,omitempty"`
	Name    string         `json:"name,omitempty"`
	V       string         `json:"v,omitempty"`
	Precond string         `json:"precondition_rv,omitempty"`
	From    string         `json:"from_rv,omitempty"`
	Code    int            `json:"code,omitempty"`
	RV      string         `json:"rv,omitempty"`
	Message string         `json:"message,omitempty"`
	Events  []ev           `json:"events,omitempty"`
	Extra   map[string]any `json:"extra,omitempty"`
	EtcdRev int64          `json:"etcd_rev,omitempty"`
	T       float64        `json:"t_s"`
}

func runTrace(c *http.Client, server, nocache, etcdEP, ns string) {
	ec, err := clientv3.New(clientv3.Config{Endpoints: []string{etcdEP}, DialTimeout: 5 * time.Second})
	if err != nil {
		panic(err)
	}
	defer ec.Close()
	ctx := context.Background()
	start := time.Now()
	headRev := func() int64 {
		r, err := ec.Get(ctx, "compact_rev_key")
		if err != nil {
			panic(err)
		}
		return r.Header.Revision
	}
	var steps []step
	add := func(s step) {
		s.T = time.Since(start).Seconds()
		s.EtcdRev = headRev()
		steps = append(steps, s)
		b, _ := json.Marshal(s)
		fmt.Println(string(b))
	}
	srvName := func(u string) string {
		if u == nocache {
			return "nocache"
		}
		return "cache"
	}
	ensureNS(c, server, ns)
	base := func(srv string) string { return fmt.Sprintf("%s/api/v1/namespaces/%s/configmaps", srv, ns) }
	type meta struct {
		Metadata struct{ ResourceVersion string } `json:"metadata"`
		Data     map[string]string                `json:"data"`
		Code     int                              `json:"code"`
		Message  string                           `json:"message"`
		Reason   string                           `json:"reason"`
	}
	write := func(sname, method, name, v, precond string) string {
		u := base(server)
		if method == "PUT" {
			u += "/" + name
		}
		x := do(c, method, u, "", cm(ns, name, 10, precond, v))
		var m meta
		json.Unmarshal(x.body, &m)
		op := map[string]string{"POST": "create", "PUT": "update"}[method]
		s := step{Step: sname, Op: op, Server: "cache", Name: name, V: v, Precond: precond, Code: x.code}
		if x.code < 300 {
			s.RV = m.Metadata.ResourceVersion
		} else {
			s.Message = m.Message
			s.Extra = map[string]any{"reason": m.Reason}
		}
		add(s)
		return s.RV
	}
	watch := func(sname, srv, from string) {
		cctx, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
		defer cancel()
		req, _ := http.NewRequestWithContext(cctx, "GET", base(srv)+"?watch=1&resourceVersion="+from, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		hr, err := c.Do(req)
		if err != nil {
			panic(err)
		}
		s := step{Step: sname, Op: "watch", Server: srvName(srv), From: from, Code: hr.StatusCode}
		dec := json.NewDecoder(hr.Body)
		for {
			var e struct {
				Type   string `json:"type"`
				Object struct {
					meta
					Metadata struct {
						Name            string `json:"name"`
						ResourceVersion string `json:"resourceVersion"`
					} `json:"metadata"`
				} `json:"object"`
			}
			if err := dec.Decode(&e); err != nil {
				break
			}
			if e.Type == "ERROR" {
				s.Events = append(s.Events, ev{Type: e.Type, Code: e.Object.Code, Reason: e.Object.Reason, Message: e.Object.Message})
			} else {
				s.Events = append(s.Events, ev{Type: e.Type, Name: e.Object.Metadata.Name, RV: e.Object.Metadata.ResourceVersion, V: e.Object.Data["v"]})
			}
		}
		hr.Body.Close()
		add(s)
	}
	list := func(sname, srv, q string) string {
		x := do(c, "GET", base(srv)+q, "", nil)
		var l struct {
			Metadata struct{ ResourceVersion string } `json:"metadata"`
			Items    []struct {
				Metadata struct {
					Name            string `json:"name"`
					ResourceVersion string `json:"resourceVersion"`
				} `json:"metadata"`
				Data map[string]string `json:"data"`
			} `json:"items"`
			Code    int    `json:"code"`
			Message string `json:"message"`
			Reason  string `json:"reason"`
		}
		json.Unmarshal(x.body, &l)
		s := step{Step: sname, Op: "list", Server: srvName(srv), Code: x.code, Extra: map[string]any{"query": q}}
		if x.code == 200 {
			s.RV = l.Metadata.ResourceVersion
			for _, it := range l.Items {
				s.Events = append(s.Events, ev{Type: "ITEM", Name: it.Metadata.Name, RV: it.Metadata.ResourceVersion, V: it.Data["v"]})
			}
		} else {
			s.Message = l.Message
			s.Extra["reason"] = l.Reason
		}
		add(s)
		return s.RV
	}
	etcdGet := func(sname string, rev int64) {
		opts := []clientv3.OpOption{}
		if rev > 0 {
			opts = append(opts, clientv3.WithRev(rev))
		}
		key := fmt.Sprintf("/registry/configmaps/%s/demo", ns)
		r, err := ec.Get(ctx, key, opts...)
		s := step{Step: sname, Op: "etcd-get", Name: key, Extra: map[string]any{"at_rev": rev}}
		if err != nil {
			s.Message = err.Error()
		} else if len(r.Kvs) == 1 {
			kv := r.Kvs[0]
			s.Extra["create_revision"] = kv.CreateRevision
			s.Extra["mod_revision"] = kv.ModRevision
			s.Extra["version"] = kv.Version
			s.Extra["value_len"] = len(kv.Value)
			n := min(len(kv.Value), 24)
			s.Extra["value_prefix_hex"] = hex.EncodeToString(kv.Value[:n])
			s.Extra["value_prefix_quoted"] = strconv.Quote(string(kv.Value[:n]))
		}
		add(s)
	}

	rvA := write("S1", "POST", "demo", "1", "")
	rvB := write("S2", "PUT", "demo", "2", rvA)
	rvC := write("S3", "POST", "other", "1", "")
	rvD := write("S4", "PUT", "demo", "3", rvB)
	write("S5", "PUT", "demo", "4", rvB) // stale precondition: expect 409
	watch("S6", server, rvA)
	watch("S7", server, rvC)
	watch("S6n", nocache, rvA)
	b, _ := strconv.ParseInt(rvB, 10, 64)
	etcdGet("S8", 0)
	etcdGet("S8b", b)
	list("S8c", server, "?resourceVersion="+rvB+"&resourceVersionMatch=Exact")
	_ = rvD
	// wait for the API server's compactor to compact past rvD
	d, _ := strconv.ParseInt(rvD, 10, 64)
	var compacted int64
	for i := 0; i < 240; i++ {
		r, err := ec.Get(ctx, "compact_rev_key")
		if err == nil && len(r.Kvs) == 1 {
			v, _ := strconv.ParseInt(string(r.Kvs[0].Value), 10, 64)
			if v >= d {
				compacted = v
				add(step{Step: "S9", Op: "compacted", Extra: map[string]any{"compact_rev": v, "compact_rev_key_version": r.Kvs[0].Version, "compact_rev_key_mod_revision": r.Kvs[0].ModRevision}})
				break
			}
		}
		time.Sleep(time.Second)
	}
	if compacted == 0 {
		panic("no compaction")
	}
	time.Sleep(2 * time.Second)
	etcdGet("S10", b)
	watch("S11", nocache, rvA)
	watch("S12", server, rvA)
	list("S13n", nocache, "?resourceVersion="+rvB+"&resourceVersionMatch=Exact")
	list("S13", server, "?resourceVersion="+rvB+"&resourceVersionMatch=Exact")
	rvNow := list("S14", nocache, "")
	go func() { time.Sleep(500 * time.Millisecond); write("S15", "PUT", "demo", "5", "") }()
	watch("S14w", nocache, rvNow)
	// push the watch cache's history window past rvA: wait until the early events are
	// more than 75 s old, then write 150 events to one ConfigMap in another namespace.
	for time.Since(start) < 100*time.Second {
		time.Sleep(time.Second)
	}
	fns := ns + "-filler"
	ensureNS(c, server, fns)
	fb := fmt.Sprintf("%s/api/v1/namespaces/%s/configmaps", server, fns)
	do(c, "POST", fb, "", cm(fns, "filler", 10, "", "0"))
	for i := 1; i <= 150; i++ {
		do(c, "PUT", fb+"/filler", "", cm(fns, "filler", 10, "", strconv.Itoa(i)))
	}
	add(step{Step: "S16", Op: "filler", Extra: map[string]any{"writes": 151, "namespace": fns}})
	watch("S17", server, rvA)
	watch("S17b", server, rvNow)
}
