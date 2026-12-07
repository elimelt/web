// Leader-failover measurements on a five-process Raft cluster built with
// etcd's raft library (go.etcd.io/raft/v3 v3.6.0, with etcd-raft.patch
// applied so the width of the election-timeout randomization can be set and,
// optionally, a rejected higher-term RequestVote leaves the timer running).
//
// One binary, two roles:
//
//	raftbench node  -id N ...   one Raft server: UDP transport on localhost,
//	                            a real ticker, state persisted to a file
//	raftbench coord -exp ...    starts five node processes, crashes leaders,
//	                            partitions followers, and writes JSON results
//
// Nodes report state changes on stdout as one line per event; the coordinator
// reads them and takes all times from the nodes' wall clocks (one host).
package main

import (
	"bufio"
	"bytes"
	"encoding/gob"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"math/rand"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"go.etcd.io/raft/v3"
	pb "go.etcd.io/raft/v3/raftpb"
)

const nNodes = 5

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: raftbench node|coord [flags]")
		os.Exit(2)
	}
	switch os.Args[1] {
	case "node":
		nodeMain(os.Args[2:])
	case "coord":
		coordMain(os.Args[2:])
	default:
		fmt.Fprintln(os.Stderr, "unknown role", os.Args[1])
		os.Exit(2)
	}
}

// ---------------------------------------------------------------- node

type nodeFlags struct {
	id          uint64
	basePort    int
	tick        time.Duration
	election    int
	heartbeat   int
	jitter      int
	preVote     bool
	checkQuorum bool
	keepTimer   bool
	delayMin    time.Duration
	delayMax    time.Duration
	dataDir     string
}

func (f *nodeFlags) register(fs *flag.FlagSet) {
	fs.IntVar(&f.basePort, "base-port", 18742, "UDP port of node 1; node i listens on base-port+i-1")
	fs.DurationVar(&f.tick, "tick", time.Millisecond, "raft tick interval")
	fs.IntVar(&f.election, "election", 150, "ElectionTick (minimum election timeout, in ticks)")
	fs.IntVar(&f.heartbeat, "heartbeat", 75, "HeartbeatTick (the paper used half the minimum election timeout)")
	fs.IntVar(&f.jitter, "jitter", -1, "randomization width in ticks (-1: stock etcd, [E, 2E-1])")
	fs.BoolVar(&f.preVote, "prevote", false, "enable PreVote")
	fs.BoolVar(&f.checkQuorum, "checkquorum", false, "enable CheckQuorum")
	fs.BoolVar(&f.keepTimer, "keep-timer", false, "keep the election timer when adopting a higher term from a rejected vote (Figure 2)")
	fs.DurationVar(&f.delayMin, "delay-min", 7*time.Millisecond, "minimum one-way message delay")
	fs.DurationVar(&f.delayMax, "delay-max", 8*time.Millisecond, "maximum one-way message delay")
	fs.StringVar(&f.dataDir, "data", "data", "directory for persisted raft state")
}

func (f *nodeFlags) args() []string {
	return []string{
		"-base-port", strconv.Itoa(f.basePort), "-tick", f.tick.String(),
		"-election", strconv.Itoa(f.election), "-heartbeat", strconv.Itoa(f.heartbeat),
		"-jitter", strconv.Itoa(f.jitter), "-prevote=" + strconv.FormatBool(f.preVote),
		"-checkquorum=" + strconv.FormatBool(f.checkQuorum), "-keep-timer=" + strconv.FormatBool(f.keepTimer),
		"-delay-min", f.delayMin.String(), "-delay-max", f.delayMax.String(), "-data", f.dataDir,
	}
}

// persisted is what a node writes before it sends any message: the
// HardState (term, vote, commit) and the log after the bootstrap snapshot.
type persisted struct {
	HS      pb.HardState
	Entries []pb.Entry
}

func confState() pb.ConfState {
	cs := pb.ConfState{}
	for i := uint64(1); i <= nNodes; i++ {
		cs.Voters = append(cs.Voters, i)
	}
	return cs
}

var outMu sync.Mutex

func emit(format string, a ...any) {
	outMu.Lock()
	fmt.Fprintf(os.Stdout, format+"\n", a...)
	outMu.Unlock()
}

func now() int64 { return time.Now().UnixNano() }

func nodeMain(argv []string) {
	var f nodeFlags
	fs := flag.NewFlagSet("node", flag.ExitOnError)
	fs.Uint64Var(&f.id, "id", 1, "node id, 1..5")
	f.register(fs)
	fs.Parse(argv)
	raft.ElectionJitterTicks = f.jitter
	raft.KeepTimerOnHigherTerm = f.keepTimer
	raft.SetLogger(&raft.DefaultLogger{Logger: discardLogger()})

	path := filepath.Join(f.dataDir, fmt.Sprintf("n%d.gob", f.id))
	var ps persisted
	if b, err := os.ReadFile(path); err == nil {
		if err := gob.NewDecoder(bytes.NewReader(b)).Decode(&ps); err != nil {
			panic(err)
		}
	}
	st := raft.NewMemoryStorage()
	if err := st.ApplySnapshot(pb.Snapshot{Metadata: pb.SnapshotMetadata{ConfState: confState(), Index: 1, Term: 1}}); err != nil {
		panic(err)
	}
	if !raft.IsEmptyHardState(ps.HS) {
		st.SetHardState(ps.HS)
	}
	if len(ps.Entries) > 0 {
		st.Append(ps.Entries)
	}
	rn, err := raft.NewRawNode(&raft.Config{
		ID: f.id, ElectionTick: f.election, HeartbeatTick: f.heartbeat, Storage: st,
		MaxSizePerMsg: 1 << 20, MaxInflightMsgs: 256, PreVote: f.preVote, CheckQuorum: f.checkQuorum,
	})
	if err != nil {
		panic(err)
	}

	conn, err := net.ListenUDP("udp", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: f.basePort + int(f.id) - 1})
	if err != nil {
		panic(err)
	}
	addrs := map[uint64]*net.UDPAddr{}
	for i := uint64(1); i <= nNodes; i++ {
		addrs[i] = &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: f.basePort + int(i) - 1}
	}
	var isolated atomic.Bool
	recvc := make(chan pb.Message, 4096)
	go func() {
		buf := make([]byte, 1<<16)
		for {
			n, _, err := conn.ReadFromUDP(buf)
			if err != nil {
				return
			}
			var m pb.Message
			if m.Unmarshal(buf[:n]) == nil && !isolated.Load() {
				recvc <- m
			}
		}
	}()
	rng := rand.New(rand.NewSource(int64(f.id)*7919 + now()))
	var rngMu sync.Mutex
	delay := func() time.Duration {
		rngMu.Lock()
		defer rngMu.Unlock()
		return f.delayMin + time.Duration(rng.Int63n(int64(f.delayMax-f.delayMin)+1))
	}
	send := func(m pb.Message) {
		if isolated.Load() {
			return
		}
		b, err := m.Marshal()
		if err != nil {
			panic(err)
		}
		to := addrs[m.To]
		time.AfterFunc(delay(), func() { conn.WriteToUDP(b, to) })
	}

	cmdc := make(chan string, 16)
	go func() {
		sc := bufio.NewScanner(os.Stdin)
		for sc.Scan() {
			cmdc <- sc.Text()
		}
		cmdc <- "quit"
	}()

	var lastSoft raft.SoftState
	lastTerm := uint64(0)
	// handle drains every Ready: persist, then send, then report.
	// drop, when non-nil, filters outgoing messages (used while crashing).
	handle := func(drop func(pb.Message) bool) (sawHeartbeat bool) {
		for rn.HasReady() {
			rd := rn.Ready()
			changed := false
			if !raft.IsEmptyHardState(rd.HardState) {
				st.SetHardState(rd.HardState)
				ps.HS = rd.HardState
				changed = true
			}
			if len(rd.Entries) > 0 {
				st.Append(rd.Entries)
				first := rd.Entries[0].Index
				keep := 0
				for keep < len(ps.Entries) && ps.Entries[keep].Index < first {
					keep++
				}
				ps.Entries = append(ps.Entries[:keep], rd.Entries...)
				changed = true
			}
			if changed {
				var b bytes.Buffer
				if err := gob.NewEncoder(&b).Encode(&ps); err != nil {
					panic(err)
				}
				tmp := path + ".tmp"
				if err := os.WriteFile(tmp, b.Bytes(), 0o644); err != nil {
					panic(err)
				}
				if err := os.Rename(tmp, path); err != nil {
					panic(err)
				}
			}
			votes, prevotes := false, false
			for _, m := range rd.Messages {
				if drop != nil && drop(m) {
					continue
				}
				switch m.Type {
				case pb.MsgVote:
					votes = true
				case pb.MsgPreVote:
					prevotes = true
				case pb.MsgHeartbeat:
					sawHeartbeat = true
				}
				send(m)
			}
			bs := rn.BasicStatus()
			t := now()
			if votes {
				emit("C %d vote %d %d", f.id, bs.Term, t)
			}
			if prevotes {
				emit("C %d prevote %d %d", f.id, bs.Term, t)
			}
			if rd.SoftState != nil && (*rd.SoftState != lastSoft || bs.Term != lastTerm) {
				lastSoft = *rd.SoftState
				lastTerm = bs.Term
				emit("S %d %s %d %d %d", f.id, lastSoft.RaftState, bs.Term, lastSoft.Lead, t)
			} else if bs.Term != lastTerm {
				lastTerm = bs.Term
				emit("S %d %s %d %d %d", f.id, bs.RaftState, bs.Term, bs.Lead, t)
			}
			rn.Advance(rd)
		}
		return
	}

	// While crashing, crashDrop filters outgoing messages and crashAt is
	// the moment the process stops.
	var crashDrop func(pb.Message) bool
	var crashAt time.Time
	die := func() {
		emit("X %d %d", f.id, now())
		time.Sleep(f.delayMax + 20*time.Millisecond)
		os.Exit(0)
	}

	emit("B %d %d", f.id, now())
	handle(nil)
	ticker := time.NewTicker(f.tick)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			rn.Tick()
			handle(crashDrop)
			if !crashAt.IsZero() && !time.Now().Before(crashAt) {
				die()
			}
		case m := <-recvc:
			rn.Step(m)
			handle(crashDrop)
		case cmd := <-cmdc:
			fields := strings.Fields(cmd)
			if len(fields) == 0 {
				continue
			}
			switch fields[0] {
			case "quit":
				os.Exit(0)
			case "isolate":
				isolated.Store(true)
				emit("I %d %d", f.id, now())
			case "heal":
				isolated.Store(false)
				emit("H %d %d", f.id, now())
			case "propose":
				rn.Propose([]byte("w"))
				handle(nil)
			case "crash":
				// As in section 8.3 of the Raft paper: the leader appends one
				// entry that reaches only the followers named in the command,
				// so the others cannot win the next election, sends one
				// synchronized round of heartbeats, and stops at a uniformly
				// random point within the following heartbeat interval.
				// Messages already in flight are still delivered.
				allowed := map[uint64]bool{f.id: true}
				if len(fields) > 1 {
					for _, s := range strings.Split(fields[1], ",") {
						v, _ := strconv.ParseUint(s, 10, 64)
						allowed[v] = true
					}
				}
				crashDrop = func(m pb.Message) bool { return m.Type == pb.MsgApp && !allowed[m.To] }
				rn.Propose([]byte("x"))
				handle(crashDrop)
				for i := 0; i < 4*f.heartbeat; i++ {
					rn.Tick()
					if handle(crashDrop) {
						break
					}
				}
				rngMu.Lock()
				wait := time.Duration(rng.Int63n(int64(f.heartbeat) * int64(f.tick)))
				rngMu.Unlock()
				crashAt = time.Now().Add(wait)
			}
		}
	}
}

// ---------------------------------------------------------------- coordinator

type event struct {
	kind  string // S, C, X, B, I, H
	id    uint64
	state string
	camp  string
	term  uint64
	lead  uint64
	t     int64
}

func parseEvent(line string) (event, bool) {
	f := strings.Fields(line)
	if len(f) < 3 {
		return event{}, false
	}
	id, _ := strconv.ParseUint(f[1], 10, 64)
	e := event{kind: f[0], id: id}
	switch f[0] {
	case "S":
		if len(f) != 6 {
			return e, false
		}
		e.state = f[2]
		e.term, _ = strconv.ParseUint(f[3], 10, 64)
		e.lead, _ = strconv.ParseUint(f[4], 10, 64)
		e.t, _ = strconv.ParseInt(f[5], 10, 64)
	case "C":
		if len(f) != 5 {
			return e, false
		}
		e.camp = f[2]
		e.term, _ = strconv.ParseUint(f[3], 10, 64)
		e.t, _ = strconv.ParseInt(f[4], 10, 64)
	default:
		e.t, _ = strconv.ParseInt(f[2], 10, 64)
	}
	return e, true
}

type cluster struct {
	nf     nodeFlags
	self   string
	procs  map[uint64]*exec.Cmd
	stdins map[uint64]*bufio.Writer
	events chan event
	// latest S event per node
	state map[uint64]event
	alive map[uint64]bool
	mu    sync.Mutex
}

func newCluster(nf nodeFlags) *cluster {
	self, _ := os.Executable()
	os.RemoveAll(nf.dataDir)
	os.MkdirAll(nf.dataDir, 0o755)
	c := &cluster{nf: nf, self: self, procs: map[uint64]*exec.Cmd{}, stdins: map[uint64]*bufio.Writer{},
		events: make(chan event, 1<<16), state: map[uint64]event{}, alive: map[uint64]bool{}}
	for i := uint64(1); i <= nNodes; i++ {
		c.start(i)
	}
	return c
}

func (c *cluster) start(id uint64) {
	args := append([]string{"node", "-id", strconv.FormatUint(id, 10)}, c.nf.args()...)
	cmd := exec.Command(c.self, args...)
	cmd.Stderr = os.Stderr
	in, _ := cmd.StdinPipe()
	out, _ := cmd.StdoutPipe()
	if err := cmd.Start(); err != nil {
		panic(err)
	}
	c.procs[id] = cmd
	c.stdins[id] = bufio.NewWriter(in)
	c.alive[id] = true
	go func() {
		sc := bufio.NewScanner(out)
		for sc.Scan() {
			if e, ok := parseEvent(sc.Text()); ok {
				c.events <- e
			}
		}
	}()
}

func (c *cluster) send(id uint64, cmd string) {
	w := c.stdins[id]
	w.WriteString(cmd + "\n")
	w.Flush()
}

func (c *cluster) shutdown() {
	for id, p := range c.procs {
		if c.alive[id] {
			c.send(id, "quit")
		}
		p.Wait()
	}
}

// pump applies one event to the tracked state.
func (c *cluster) apply(e event) {
	switch e.kind {
	case "S":
		c.state[e.id] = e
	case "X":
		c.alive[e.id] = false
	}
}

// stableLeader returns the leader if every live node agrees on it at one term.
func (c *cluster) stableLeader() (uint64, uint64, bool) {
	var lead, term uint64
	for id := uint64(1); id <= nNodes; id++ {
		if !c.alive[id] {
			return 0, 0, false
		}
		s, ok := c.state[id]
		if !ok {
			return 0, 0, false
		}
		if s.state == "StateLeader" {
			if lead != 0 && lead != id {
				return 0, 0, false
			}
			lead = id
		}
	}
	if lead == 0 {
		return 0, 0, false
	}
	term = c.state[lead].term
	for id := uint64(1); id <= nNodes; id++ {
		s := c.state[id]
		if id != lead && (s.state != "StateFollower" || s.lead != lead || s.term != term) {
			return 0, 0, false
		}
	}
	return lead, term, true
}

// waitStable drains events until the cluster has a stable leader.
func (c *cluster) waitStable(timeout time.Duration) (uint64, uint64, bool) {
	deadline := time.After(timeout)
	for {
		if l, t, ok := c.stableLeader(); ok {
			return l, t, true
		}
		select {
		case e := <-c.events:
			c.apply(e)
		case <-deadline:
			return 0, 0, false
		}
	}
}

// drainFor applies events for d.
func (c *cluster) drainFor(d time.Duration, f func(event)) {
	deadline := time.After(d)
	for {
		select {
		case e := <-c.events:
			c.apply(e)
			if f != nil {
				f(e)
			}
		case <-deadline:
			return
		}
	}
}

type electionTrial struct {
	DowntimeMs       float64 `json:"downtime_ms"`
	Terms            uint64  `json:"terms"`          // new leader's term minus the crashed leader's
	VoteCampaigns    int     `json:"vote_campaigns"` // RequestVote broadcasts by any node
	PreVoteCampaigns int     `json:"prevote_campaigns"`
	Censored         bool    `json:"censored,omitempty"`
}

func runElection(nf nodeFlags, trials int, capDur time.Duration, equalLogs bool, rng *rand.Rand, log func(string)) []electionTrial {
	c := newCluster(nf)
	defer c.shutdown()
	if _, _, ok := c.waitStable(30 * time.Second); !ok {
		panic("no initial leader")
	}
	var res []electionTrial
	for len(res) < trials {
		c.drainFor(time.Duration(200+rng.Intn(300))*time.Millisecond, nil)
		lead, term, ok := c.stableLeader()
		if !ok {
			if lead, term, ok = c.waitStable(30 * time.Second); !ok {
				panic("cluster did not stabilize")
			}
		}
		var others []uint64
		for id := uint64(1); id <= nNodes; id++ {
			if id != lead {
				others = append(others, id)
			}
		}
		rng.Shuffle(len(others), func(i, j int) { others[i], others[j] = others[j], others[i] })
		if equalLogs {
			c.send(lead, "crash") // the new entry reaches no follower
		} else {
			c.send(lead, fmt.Sprintf("crash %d,%d", others[0], others[1]))
		}
		var tc int64
		tr := electionTrial{}
		seenVote := map[string]bool{}
		deadline := time.After(capDur + 2*time.Second)
	wait:
		for {
			select {
			case e := <-c.events:
				c.apply(e)
				switch e.kind {
				case "X":
					tc = e.t
				case "C":
					if e.camp == "vote" {
						k := fmt.Sprintf("%d/%d", e.id, e.term)
						if !seenVote[k] {
							seenVote[k] = true
							tr.VoteCampaigns++
						}
					} else {
						tr.PreVoteCampaigns++
					}
				case "S":
					if e.state == "StateLeader" && e.id != lead && e.term > term && tc != 0 {
						tr.DowntimeMs = float64(e.t-tc) / 1e6
						tr.Terms = e.term - term
						break wait
					}
				}
				if tc != 0 && time.Duration(now()-tc) > capDur {
					tr.Censored = true
					tr.DowntimeMs = float64(now()-tc) / 1e6
					break wait
				}
			case <-deadline:
				tr.Censored = true
				tr.DowntimeMs = float64(now()-tc) / 1e6
				break wait
			}
		}
		c.procs[lead].Wait()
		c.start(lead)
		res = append(res, tr)
		if len(res)%20 == 0 {
			log(fmt.Sprintf("  %d trials, last %.1f ms terms %d", len(res), tr.DowntimeMs, tr.Terms))
		}
	}
	return res
}

type partitionTrial struct {
	LeaderChanged bool    `json:"leader_changed"`
	TermsAdded    uint64  `json:"terms_added"`   // cluster term after heal minus before isolation
	IsolatedTerm  uint64  `json:"isolated_term"` // isolated node's term at heal minus before
	LeaderlessMs  float64 `json:"leaderless_ms"`
}

// runPartition isolates one follower for isolateDur, heals it, and watches
// for watchDur whether the cluster's leader is disturbed.
func runPartition(nf nodeFlags, trials int, isolateDur, watchDur time.Duration, rng *rand.Rand, log func(string)) []partitionTrial {
	c := newCluster(nf)
	defer c.shutdown()
	if _, _, ok := c.waitStable(30 * time.Second); !ok {
		panic("no initial leader")
	}
	var res []partitionTrial
	for len(res) < trials {
		c.drainFor(time.Duration(300+rng.Intn(300))*time.Millisecond, nil)
		lead, term, ok := c.stableLeader()
		if !ok {
			if lead, term, ok = c.waitStable(30 * time.Second); !ok {
				panic("cluster did not stabilize")
			}
		}
		var victim uint64
		for victim == 0 || victim == lead {
			victim = uint64(1 + rng.Intn(nNodes))
		}
		c.send(victim, "isolate")
		c.drainFor(isolateDur, nil)
		isoTerm := c.state[victim].term
		c.send(victim, "heal")
		tr := partitionTrial{IsolatedTerm: isoTerm - term}
		// Leaderless time: from the moment the old leader steps down until
		// some node becomes leader again.
		var down int64
		c.drainFor(watchDur, func(e event) {
			if e.kind != "S" {
				return
			}
			if e.id == lead && e.state != "StateLeader" && down == 0 {
				down = e.t
				tr.LeaderChanged = true
			}
			if e.state == "StateLeader" && e.term > term && down != 0 && tr.LeaderlessMs == 0 {
				tr.LeaderlessMs = float64(e.t-down) / 1e6
			}
		})
		if l, t, ok := c.waitStable(10 * time.Second); ok {
			tr.TermsAdded = t - term
			if l != lead {
				tr.LeaderChanged = true
			}
		}
		res = append(res, tr)
		if len(res)%10 == 0 {
			log(fmt.Sprintf("  %d trials", len(res)))
		}
	}
	return res
}

func quantile(xs []float64, q float64) float64 {
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	if len(s) == 0 {
		return 0
	}
	// nearest-rank
	k := int(q*float64(len(s))+0.999999) - 1
	if k < 0 {
		k = 0
	}
	if k >= len(s) {
		k = len(s) - 1
	}
	return s[k]
}

func coordMain(argv []string) {
	var nf nodeFlags
	fs := flag.NewFlagSet("coord", flag.ExitOnError)
	nf.register(fs)
	exp := fs.String("exp", "election", "election | partition")
	jitters := fs.String("jitters", "0,1,5,25,50,150", "comma-separated randomization widths in ticks (election)")
	modes := fs.String("modes", "none,prevote", "comma-separated: none, prevote, checkquorum, both")
	trials := fs.Int("trials", 100, "trials per setting")
	capDur := fs.Duration("cap", 20*time.Second, "give up on an election after this long (election)")
	isolate := fs.Duration("isolate", 2*time.Second, "how long a follower stays isolated (partition)")
	watch := fs.Duration("watch", 1500*time.Millisecond, "how long to watch after healing (partition)")
	equalLogs := fs.Bool("equal-logs", false, "crash without first giving two followers a longer log (election)")
	seed := fs.Int64("seed", 1, "coordinator seed (choice of followers and pauses)")
	out := fs.String("out", "", "output JSON file (appends one object per setting as a JSON line)")
	fs.Parse(argv)
	rng := rand.New(rand.NewSource(*seed))
	logf := func(s string) { fmt.Fprintln(os.Stderr, s) }
	var w *os.File
	if *out != "" {
		var err error
		w, err = os.OpenFile(*out, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
		if err != nil {
			panic(err)
		}
		defer w.Close()
	}
	write := func(v any) {
		b, _ := json.Marshal(v)
		if w != nil {
			w.Write(append(b, '\n'))
		}
	}
	for _, mode := range strings.Split(*modes, ",") {
		cfg := nf
		cfg.preVote = mode == "prevote" || mode == "both"
		cfg.checkQuorum = mode == "checkquorum" || mode == "both"
		switch *exp {
		case "election":
			for _, js := range strings.Split(*jitters, ",") {
				j, _ := strconv.Atoi(js)
				cfg.jitter = j
				logf(fmt.Sprintf("election mode=%s jitter=%d", mode, j))
				start := time.Now()
				res := runElection(cfg, *trials, *capDur, *equalLogs, rng, logf)
				var d []float64
				for _, r := range res {
					d = append(d, r.DowntimeMs)
				}
				summary := map[string]any{"median": quantile(d, 0.5), "p90": quantile(d, 0.9), "max": quantile(d, 1)}
				logf(fmt.Sprintf("  done in %s: %v", time.Since(start).Round(time.Second), summary))
				write(map[string]any{
					"exp": "election", "mode": mode, "equal_logs": *equalLogs, "keep_timer": cfg.keepTimer, "election_ticks": cfg.election, "jitter_ticks": j,
					"tick_ms": float64(cfg.tick) / 1e6, "heartbeat_ticks": cfg.heartbeat,
					"delay_ms": []float64{float64(cfg.delayMin) / 1e6, float64(cfg.delayMax) / 1e6},
					"seed":     *seed, "trials": res, "summary_ms": summary,
				})
			}
		case "partition":
			logf(fmt.Sprintf("partition mode=%s", mode))
			res := runPartition(cfg, *trials, *isolate, *watch, rng, logf)
			write(map[string]any{
				"exp": "partition", "mode": mode, "election_ticks": cfg.election, "jitter_ticks": cfg.jitter,
				"tick_ms": float64(cfg.tick) / 1e6, "heartbeat_ticks": cfg.heartbeat,
				"delay_ms":  []float64{float64(cfg.delayMin) / 1e6, float64(cfg.delayMax) / 1e6},
				"isolate_s": isolate.Seconds(), "seed": *seed, "trials": res,
			})
		}
	}
}

func discardLogger() *log.Logger { return log.New(io.Discard, "", 0) }
