"""Packet-level reference for the TcpCwnd figure (a simulation, not a measurement).

An event-driven simulator, written separately from the figure's round-based
model, of one TCP sender crossing a drop-tail bottleneck:

- packets of 1500 bytes; the bottleneck serves one packet every 1/rate s and
  holds `buffer` packets; propagation delay is base RTT / 2 each way;
- the receiver ACKs every packet at once, cumulatively, and reports which
  packets above the hole it holds (as SACK does);
- a transmission is declared lost when three transmissions sent after it
  have been ACKed (DupThresh = 3, RFC 5681 / RFC 6675). On the first loss of a window the
  sender reduces once (Reno: ssthresh = cwnd / 2; CUBIC: RFC 9438 with
  beta = 0.7 and fast convergence), retransmits lost packets first, and
  leaves recovery when everything sent before the loss is ACKed;
- per ACK: slow start adds one packet; Reno adds 1/cwnd; CUBIC moves cwnd
  toward W_cubic(t + RTT) by (target - cwnd) / cwnd, with the Reno-friendly
  estimate as a floor (RFC 9438, 4.2 and 4.3).

Writes summaries the figure's tests compare against:
  python3 cwnd_reference.py > reference.json
  python3 cwnd_reference.py steer > steer_reference.json   # the path on the page
"""
import collections
import heapq
import json
import math
import sys

PKT_BITS = 1500 * 8
C, BETA = 0.4, 0.7
ALPHA = 3 * (1 - BETA) / (1 + BETA)


def simulate(algo, rtt_ms, rate_mbps=100, buffer_bdp=0.5, seconds=30.0, iw=10, rate_at=None, buf=None):
    rate = rate_mbps * 1e6 / PKT_BITS
    rate_at = rate_at or (lambda t: rate)
    base = rtt_ms / 1000
    bdp = rate * base
    buf = buf or max(1, round(buffer_bdp * bdp))
    ev = []  # (time, order, kind, seq)
    order = 0

    def push(t, kind, seq):
        nonlocal order
        order += 1
        heapq.heappush(ev, (t, order, kind, seq))

    cwnd, ssthresh = float(iw), math.inf
    next_seq = 0
    acked = set()
    retx_pending = []     # heap of seqs to retransmit
    in_flight = collections.OrderedDict()  # xmit id -> (seq, send time), in send order
    xmit = 0
    max_acked_xmit = -1
    queue_len = 0
    link_free = 0.0
    recovery_point = -1   # recovery ends when cum ack passes this
    cum = 0               # lowest unacked seq
    w_max, epoch, k, w_est = 0.0, -1.0, 0.0, 0.0
    events = 0
    delivered = 0
    lost = 0
    samples = []          # (t, cwnd)
    min_rtt = base

    def reduce(t):
        nonlocal ssthresh, cwnd, w_max, epoch
        w = cwnd
        if algo == "reno":
            ssthresh = max(w / 2, 2)
        else:
            w_max = (w * (1 + BETA) / 2) if w < w_max else w
            ssthresh = max(w * BETA, 2)
            epoch = -1.0
        cwnd = ssthresh

    def transmit(t, seq):
        nonlocal queue_len, link_free, xmit, lost
        xmit += 1
        in_flight[xmit] = (seq, t)
        if queue_len >= buf:
            lost += 1
            return  # dropped at the bottleneck
        queue_len += 1
        start = max(t, link_free)
        link_free = start + 1 / rate_at(t)
        push(link_free, "depart", xmit)

    def pipe():
        return len(in_flight)

    def send_more(t):
        nonlocal next_seq
        while pipe() < math.floor(cwnd):
            if retx_pending:
                seq = heapq.heappop(retx_pending)
                if seq in acked:
                    continue
                transmit(t, seq)
            else:
                transmit(t, next_seq)
                next_seq += 1

    send_more(0.0)
    t = 0.0
    while ev:
        t, _, kind, xid = heapq.heappop(ev)
        if t > seconds:
            break
        if kind == "depart":
            queue_len -= 1
            push(t + base, "ack", xid)  # half RTT to the receiver, half back
            continue
        # an ACK for transmission xid
        if xid not in in_flight:
            continue
        seq, t_sent = in_flight.pop(xid)
        max_acked_xmit = max(max_acked_xmit, xid)
        if seq in acked:
            continue
        acked.add(seq)
        delivered += 1
        rtt = t - t_sent
        min_rtt = min(min_rtt, rtt)
        while cum in acked:
            cum += 1
        # loss detection: a transmission with three later transmissions ACKed is lost
        newly_lost = []
        while in_flight:
            first = next(iter(in_flight))
            if first > max_acked_xmit - 3:
                break
            s_lost, _ = in_flight.pop(first)
            if s_lost not in acked:
                newly_lost.append(s_lost)
                heapq.heappush(retx_pending, s_lost)
        if newly_lost and cum > recovery_point:
            events += 1
            reduce(t)
            recovery_point = next_seq - 1
        elif cum > recovery_point:
            # growth, outside recovery
            if cwnd < ssthresh:
                cwnd += 1
            elif algo == "reno":
                cwnd += 1 / cwnd
            else:
                if epoch < 0:
                    epoch = t
                    if w_max < cwnd:
                        w_max, k = cwnd, 0.0
                    else:
                        k = ((w_max - cwnd) / C) ** (1 / 3)
                    w_est = cwnd
                el = t - epoch
                w_est += (1 if w_est >= w_max else ALPHA) / cwnd
                wc = C * (el - k) ** 3 + w_max
                if wc < w_est:
                    cwnd = max(cwnd, w_est)
                else:
                    target = min(max(C * (el + rtt - k) ** 3 + w_max, cwnd), 1.5 * cwnd)
                    cwnd += (target - cwnd) / cwnd
        samples.append((t, cwnd))
        send_more(t)

    # time-weighted mean cwnd over ACK arrivals
    area = sum((b[0] - a[0]) * a[1] for a, b in zip(samples, samples[1:]))
    span = samples[-1][0] - samples[0][0]
    return {
        "algo": algo, "rtt_ms": rtt_ms, "rate_mbps": rate_mbps, "buffer_bdp": buffer_bdp, "seconds": seconds,
        "utilization": delivered * PKT_BITS / seconds / (rate_mbps * 1e6),
        "mean_cwnd": area / span, "congestion_events": events, "delivered": delivered, "lost": lost,
    }


if __name__ == "__main__" and sys.argv[1:] == ["steer"]:
    halved = lambda t: 2000 if 25 <= t < 40 else 4000
    runs = [simulate(a, 100, 48, seconds=60.0, rate_at=halved, buf=150) for a in ("reno", "cubic")]
    json.dump({"generator": "cwnd_reference.py steer", "runs": runs}, sys.stdout, indent=1)
elif __name__ == "__main__":
    out = []
    for algo in ("reno", "cubic"):
        for rtt in (10, 20, 40, 80):
            out.append(simulate(algo, rtt))
            print(out[-1], file=sys.stderr)
    json.dump({"generator": "cwnd_reference.py", "runs": out}, sys.stdout, indent=1)
