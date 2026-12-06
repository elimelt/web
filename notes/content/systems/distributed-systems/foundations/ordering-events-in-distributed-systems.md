---
title: Time, Clocks, and the Ordering of Events in a Distributed System
aliases:
  - distributed-systems/ordering-events-in-distributed-systems
  - systems/distributed-systems/ordering-events-in-distributed-systems
category: Distributed Systems
tags:
  - distributed-systems
  - logical-clocks
  - physical-clocks
  - clock-synchronization
  - paper-notes
date: 2024-04-07
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Lamport's 1978 paper on the happened-before relation, logical clocks and the total ordering they induce, the mutual exclusion algorithm built on that ordering, and the synchronization bounds for physical clocks.
sources:
  - title: Time, Clocks, and the Ordering of Events in a Distributed System (Lamport, 1978)
    url: https://lamport.azurewebsites.net/pubs/time-clocks.pdf
    type: paper
---

[Lamport's 1978 paper](https://lamport.azurewebsites.net/pubs/time-clocks.pdf) defines the happened-before relation on the events of a distributed system that has no shared clock, and constructs logical clocks consistent with that relation. It then derives how closely physical clocks must be synchronized to avoid ordering anomalies.

## Problem

An ideal ordering of the events in a distributed system would follow the physical times at which they occurred. No process can observe that order directly, since a process observes only its own events and the messages it exchanges. A partial ordering can instead be defined that captures every ordering the system itself could observe, and then extended to a total ordering consistent with the partial one.

The paper's orderings are strict. A partial ordering is irreflexive and transitive, and a total ordering is a partial ordering under which any two distinct elements are comparable.

## Notation

- $a \rightarrow b$: event $a$ happened before event $b$. The relation $\to$ is the smallest relation satisfying three conditions:
  - If $a$ and $b$ are events in the same process and $a$ comes first, then $a \to b$.
  - If $a$ is the sending of a message and $b$ is the receipt of that message, then $a \rightarrow b$.
  - If $a \rightarrow b$ and $b \rightarrow c$, then $a \rightarrow c$.

  Lamport assumes $a \nrightarrow a$ for every event, which makes $\to$ an irreflexive partial ordering. Equivalently, $a \to b$ means that $a$ could have causally affected $b$. Two distinct events are *concurrent* if neither $a \to b$ nor $b \to a$.
- $C_i\langle a \rangle$: the clock value of process $P_i$ when event $a$ occurs.
- $a \Rightarrow b$: the total order built from the clocks. Ties are broken by an arbitrary total order $\prec$ on processes (for example, lexicographic order of process identifiers). For $a$ in $P_i$ and $b$ in $P_j$:

$$
a \Rightarrow b \iff C_i\langle a \rangle < C_j\langle b \rangle \lor (C_i\langle a \rangle = C_j\langle b \rangle \land P_i \prec P_j)
$$

Provided the clocks satisfy the clock condition below, $a \to b \implies a \Rightarrow b$, so the total order extends the partial one. The reverse implication fails, since $\Rightarrow$ also orders concurrent events.

The following diagram shows three processes with local events and two messages. Every path along a process line or a message arrow gives a happened-before chain; events with no such path between them are concurrent.

```mermaid
sequenceDiagram
    participant P1 as Process P1
    participant P2 as Process P2
    participant P3 as Process P3

    Note over P1: a (local event)
    P1->>P2: m1 (send = b, receive = c)
    Note over P3: d (local event)
    Note over P2: e (local event)
    P2->>P3: m2 (send = f, receive = g)
    Note over P3: h (local event)
    Note over P1,P3: a → b → c → e → f → g → h is a happened-before chain
    Note over P1,P3: d is concurrent with a, b, c, e, and f (no message path connects them)
```

## Clock condition

For any events $a, b$: if $a \to b$, then $C\langle a \rangle < C\langle b \rangle$.

The clock condition holds under two implementation rules. Each process increments its clock between any two of its own events, and when event $a$ sends a message $m$ carrying the timestamp $T_m = C_i\langle a \rangle$, the receiving process sets its clock at the receipt event $b$ to some value greater than $T_m$ (and at least its current value).

A common implementation adds 1 before each event and, on receipt, sets the clock to $\max(C, T_m) + 1$. Starting every clock at 0, the [[#Notation|diagram above]] gives $a = 1$ and $b = 2$ on $P_1$; $c = \max(0, 2) + 1 = 3$, $e = 4$ and $f = 5$ on $P_2$; and $d = 1$, $g = \max(1, 5) + 1 = 6$ and $h = 7$ on $P_3$. The chain from $a$ to $h$ gets the increasing values 1 through 7. The converse fails: $d$ has a smaller timestamp than $b$, yet the two are concurrent, so Lamport timestamps cannot detect concurrency. [[systems/distributed-systems/foundations/clocks#Vector Clocks|Vector clocks]] can. Events $a$ and $d$ tie at 1, and $\Rightarrow$ places $a$ first if $P_1 \prec P_3$.

## Synchronized access to a shared resource

The paper uses the total order to solve mutual exclusion. The algorithm grants a resource to processes subject to three conditions:

- (I) A process which has been granted the resource must release it before it can be granted to another process.
- (II) Different requests for the resource must be granted in the order in which they are made.
- (III) If every process which is granted the resource eventually releases it, then every request is eventually granted.

Condition II rules out a central scheduler $P_0$ that grants requests in arrival order. If $P_1$ sends a request to $P_0$ and then a message to $P_2$, which then sends its own request, the request of $P_2$ can arrive first, and granting it violates II.

### Assumptions

For any two processes $P_i$ and $P_j$, messages sent by $P_i$ to $P_j$ are received in the order they were sent, and every message is eventually received. The paper notes that message numbers and acknowledgments, as in TCP, remove the need for both assumptions. Every process can also send directly to every other.

The protocol requires active participation from every process. If any one process fails the whole system stops, because a request cannot be granted until every process has responded.

### Algorithm

1. To request the resource, process $P_i$ sends a message $T_m:P_i$ *request* to all other processes and puts that message on its own request queue, where $T_m$ is the current clock value of $P_i$.
2. When process $P_j$ receives $T_m:P_i$ *request*, it places it on its request queue and sends a *reply* message to $P_i$ with its current clock value.
3. To release the resource, $P_i$ removes $T_m:P_i$ *request* from its request queue and sends a *release* message with its current clock value to all other processes.
4. When process $P_j$ receives a $P_i$ *release* message, it removes $T_m:P_i$ *request* from its request queue.
5. $P_i$ is granted the resource when both conditions hold:
   - Its own $T_m:P_i$ *request* is ordered by $\Rightarrow$ before every other *request* in its queue.
   - $P_i$ has received a message timestamped later than $T_m$ from every other process.

The second test is what makes the local decision safe. Channels are FIFO, so once $P_i$ holds a message from $P_j$ timestamped after $T_m$, any request from $P_j$ with an earlier timestamp has already arrived and sits in the queue of $P_i$. Each entry costs $3(N-1)$ messages among $N$ processes; [[systems/distributed-systems/foundations/mutual-exclusion|mutual exclusion]] covers algorithms that need fewer.

```mermaid
sequenceDiagram
    participant P1
    participant P2
    participant P3

    Note over P1: enqueue T1:P1 request locally
    P1->>P2: request (T1)
    P1->>P3: request (T1)
    Note over P2: enqueue T1:P1 request
    Note over P3: enqueue T1:P1 request
    P2-->>P1: reply (T2 > T1)
    P3-->>P1: reply (T3 > T1)
    Note over P1: T1:P1 is earliest request in queue and P1 has messages later than T1 from P2 and P3 → granted
    Note over P1: uses the resource
    Note over P1: dequeue T1:P1 request
    P1->>P2: release (T4)
    P1->>P3: release (T4)
    Note over P2: dequeue T1:P1 request
    Note over P3: dequeue T1:P1 request
```

### State machine perspective

The algorithm is an instance of replicated state machines. Take $C$ to be a set of commands and $S$ a set of states, with a transition function

$$
e: C \times S \to S
$$

where $e(c, s) = s'$ means executing command $c$ in state $s$ moves the machine to state $s'$. Here the state is the request queue and the commands are the request and release messages:

$$
C = \{ P_i \text{ request}, P_i \text{ release} \}
$$

Executing $P_i \text{ request}$ appends the request to the queue, $P_i \text{ release}$ removes it, and the request at the head of the queue holds the resource. Each process runs a copy of the state machine and executes a command timestamped $T$ only once it has learned of every command, from every process, with a timestamp at most $T$. Every copy then executes the same commands in the same order and passes through the same states. The construction implements any synchronization expressible as a state machine.

## Anomalous behavior of the total ordering

Consider a nationwide system. A person issues request $a$ at node $A$, then phones a friend in another city who issues request $b$ at node $B$. The total ordering can place $b \Rightarrow a$ even though $a$ was issued first, because the message that establishes the real ordering (the phone call) is external to the system.

Formally, let $\mathscr{L}$ be the set of all relevant events in the world and $L$ the set of events inside the system, so $L \subseteq \mathscr{L}$. In the scenario above, $a \to_{\mathscr{L}} b$ holds but $a \to_{L} b$ does not. No algorithm that uses only the events in $L$ can guarantee that $a$ is ordered before $b$.

The paper gives two remedies.

1. Users carry timestamps across the external channel: the person at $A$ passes on the timestamp $T_a$, and $b$ is issued with a later one. This places the burden on users.
2. Clocks are constructed to satisfy the strong clock condition: for events $a, b$ in $L$, if $a \to_{\mathscr{L}} b$, then $C\langle a \rangle < C\langle b \rangle$. Logical clocks do not satisfy it in general, because they observe only $\to_L$. Physical clocks, running independently, can satisfy it.

## Physical clocks

Let $C_i(t)$ be the value of clock $C_i$ at physical time $t$. Assume $C_i(t)$ is differentiable except at isolated jumps where the clock is reset. A discrete clock fits this model with an error of up to half a tick.

$\frac{dC_i(t)}{dt}$ is the rate the clock runs at time $t$, and a perfect clock runs at rate 1. Assume every clock runs at nearly the correct rate:

$$
\exists \kappa \ll 1 \text{ such that } \forall i, t: \left|\frac{dC_i(t)}{dt} - 1\right| < \kappa
$$

The paper notes $\kappa \le 10^{-6}$ for typical crystal controlled clocks.

Rate accuracy alone is insufficient, since independent clocks drift apart, so a synchronization algorithm must periodically bring them together. We require the clocks synchronized to within some bound $\epsilon$:

$$
\forall i, j, t: |C_i(t) - C_j(t)| < \epsilon
$$

Now let $\mu$ be a lower bound on the delay of any message between processes, including external ones such as the phone call: if event $a$ occurs at physical time $t$ and event $b$ in another process satisfies $a \to_{\mathscr{L}} b$, then $b$ occurs after $t + \mu$. The shortest distance between two processes divided by the speed of light is always a valid $\mu$. To avoid the anomalous behavior above, an event at time $t + \mu$ must get a larger timestamp than any event at time $t$:

$$
\forall i, j, t: C_i(t + \mu) - C_j(t) > 0
$$

Assume clocks are only ever reset forward; setting a clock back could give a later event in the same process a smaller timestamp, violating the clock condition. The rate bound then gives $C_i(t + \mu) - C_i(t) > (1 - \kappa)\mu$, and the synchronization bound gives $C_i(t) > C_j(t) - \epsilon$. Adding these, $C_i(t + \mu) - C_j(t) > (1 - \kappa)\mu - \epsilon$, which is positive whenever

$$
\frac{\epsilon}{1 - \kappa} \le \mu
$$

The permitted clock disagreement is therefore bounded by the minimum message delay. If a message can travel between two processes in less time than their clocks may disagree, anomalous orderings are possible.

### Clock synchronization algorithm

Let $m$ be a message sent at time $t$ and received at time $t'$. Let $v_m = t' - t$ be the total delay of the message. The receiver does not know $v_m$, but it knows some lower bound $\mu_m$ on the delay. Define $\xi_m = v_m - \mu_m$ as the unpredictable delay of the message.

The physical clocks follow two rules.

1. For each $i$, if $P_i$ does not receive a message at physical time $t$, then $C_i$ is differentiable at $t$ and $\frac{dC_i(t)}{dt} > 0$.
2. If $P_i$ sends a message $m$ at physical time $t$, then $m$ contains a timestamp $T_m = C_i(t)$. Upon receiving $m$ at physical time $t'$, $P_j$ sets $C_j(t') = \max(\lim_{\delta \to 0} C_j(t' - \delta), T_m + \mu_m)$.

Rule 2 only moves a clock forward, to at least $T_m + \mu_m$. The paper proves how close this keeps the clocks. Let the processes form a strongly connected graph of diameter $d$ (any process reaches any other over at most $d$ direct links), let $\mu_m \le \mu$ for every message, and let the rate bound hold. If every $\tau$ seconds each link carries a message with unpredictable delay less than $\xi$, then after a startup period of about $\tau d$ the clocks satisfy the synchronization bound with

$$
\epsilon \approx d(2\kappa\tau + \xi)
$$

assuming $\mu + \xi \ll \tau$. Two clocks can drift $2\kappa\tau$ apart between synchronizing messages, and each of the $d$ hops on a path contributes that drift and one unpredictable delay. With $\kappa = 10^{-6}$, $\tau = 1$ s, $\xi = 100\ \mu$s and $d = 2$, the bound is $\epsilon \approx 2(2 + 100)\ \mu$s $= 204\ \mu$s, dominated by the unpredictable delay. Anomalies are then ruled out for any causal channel whose minimum delay exceeds about $204\ \mu$s, which at the speed of light means endpoints more than about 61 km apart.

## Sources

- Leslie Lamport. [Time, Clocks, and the Ordering of Events in a Distributed System](https://lamport.azurewebsites.net/pubs/time-clocks.pdf). *Communications of the ACM* 21(7):558–565, 1978.

## Related notes

- [[systems/distributed-systems/foundations/clocks|distributed clocks]]
- [[systems/distributed-systems/foundations/consistent-global-state|consistent global state]]
- [[systems/distributed-systems/foundations/mutual-exclusion|mutual exclusion]]
- [[systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects|Synchronizing Access to Shared Objects]]
