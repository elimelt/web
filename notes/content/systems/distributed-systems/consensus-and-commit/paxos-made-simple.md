---
title: Paxos Made Simple
aliases:
  - distributed-systems/paxos-made-simple
  - systems/distributed-systems/paxos-made-simple
category: Distributed Systems
tags:
  - paxos
  - consensus
  - distributed-systems
  - paper-notes
date: 2024-04-24
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Lamport's Paxos Made Simple, covering the derivation of the protocol from its safety requirements, learners, progress, and the multi-instance state machine construction.
sources:
  - title: Paxos Made Simple (Lamport, 2001)
    url: https://lamport.azurewebsites.net/pubs/paxos-simple.pdf
    type: paper
---

[Paxos Made Simple](https://lamport.azurewebsites.net/pubs/paxos-simple.pdf) (Lamport, 2001) derives the Paxos consensus algorithm from the safety requirements of consensus, strengthening a chain of constraints until each can be enforced by a local rule of a proposer or an acceptor. The paper then treats learners, progress, and the implementation of a replicated state machine. [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos introduction]] presents the same protocol operationally, with step-through figures of its executions.

## The problem

Given a set of processes that can propose values, a consensus algorithm ensures that a single one of the proposed values is chosen. Safety requires the following:

- Only a value that has been proposed may be chosen.
- Only a single value is chosen.
- A process never learns that a value has been chosen unless it actually has been.

The setting is asynchronous and non-Byzantine. Agents run at arbitrary speed, fail by stopping, and may restart. Messages can take arbitrarily long to arrive and can be lost or duplicated, but are never corrupted. Because every agent may fail after a value is chosen and then restart, some information must survive a restart on stable storage.

## Choosing a value

Paxos has three roles: *proposers* propose values, *acceptors* accept proposals, and *learners* find out which value was chosen. A single process can play several roles.

A value is chosen when a single proposal with that value has been accepted by a majority of acceptors. The safety argument rests on the fact that any two majorities share an acceptor.

### P1: An acceptor must accept the first proposal it receives

P1 ensures that a value is chosen when a single proposer proposes a single value and nothing fails. With several proposers, P1 allows every acceptor to accept some value while no value has a majority; with two values each accepted by half the acceptors, the failure of one acceptor can make it impossible to tell which was chosen. P1 and the majority rule together therefore require that an acceptor be allowed to accept more than one proposal. Proposals are assigned distinct numbers, and a proposal is a (number, value) pair.

### P2: If a proposal with value $v$ is chosen, then every higher-numbered proposal that is chosen has value $v$

P2 allows several proposals to be chosen but requires them to carry the same value, so only one value is chosen. The remainder of the derivation strengthens P2 into a property that can be implemented.

#### P2a: If a proposal with value $v$ is chosen, then every higher-numbered proposal accepted by any acceptor has value $v$

A proposal is chosen only if it is accepted, so P2a implies P2. But P2a conflicts with P1. Suppose a value has been chosen while some acceptor $c$ has received no proposal at all. A proposer that has not heard of the chosen value then issues a higher-numbered proposal with a different value. P1 requires $c$ to accept that proposal, which violates P2a. The constraint is therefore moved to the proposers.

#### P2b: If a proposal with value $v$ is chosen, then every higher-numbered proposal issued by any proposer has value $v$

An acceptor can accept only a proposal that some proposer issued, so P2b implies P2a. A proposer cannot observe whether a value has been chosen, so P2b is implemented through a condition on what the proposer has learned before issuing.

#### P2c: For any $v$ and $n$, if a proposal with value $v$ and number $n$ is issued, there is a set $S$ consisting of a majority of acceptors such that either (a) no acceptor in $S$ has accepted any proposal numbered less than $n$, or (b) $v$ is the value of the highest-numbered proposal among all proposals numbered less than $n$ accepted by the acceptors in $S$

Maintaining P2c as an invariant gives the full chain

$$
\text{P2c} \implies \text{P2b} \implies \text{P2a} \implies \text{P2}.
$$

The first implication follows by induction on proposal numbers. Suppose $(m, v)$ is chosen, so every acceptor in some majority $C$ has accepted it, and assume every proposal numbered $m$ through $n - 1$ has value $v$. A proposal numbered $n$ is issued with some majority $S$, which contains at least one acceptor of $C$. That acceptor has accepted a proposal numbered at least $m$, so case (a) of P2c does not hold, and the highest-numbered proposal below $n$ accepted in $S$ is numbered between $m$ and $n - 1$. By the induction hypothesis its value is $v$, and case (b) forces the new proposal to carry $v$.

The rule takes the *highest-numbered* reported value, not any reported value. With acceptors A1, A2 and A3, suppose A1 accepted $(1, x)$ and nothing else, while A2 and A3 accepted $(2, y)$, so $y$ is chosen. A proposer for $n = 3$ that hears from A1 and A2 receives reports of $(1, x)$ and $(2, y)$, and taking $y$ is safe. Had it proposed $x$, A1 and A2 could accept $(3, x)$, and a second value would be chosen.

### Issuing a proposal

To keep P2c invariant, a proposer that wants to issue proposal $n$ must learn the highest-numbered proposal below $n$ that has been or will be accepted by each acceptor in some majority. Past acceptances can be reported, but future ones cannot be predicted, so the proposer prevents them: its *prepare* request asks each acceptor to promise never again to accept a proposal numbered less than $n$. [Phase 1](#phase-1) and [phase 2](#phase-2) state the protocol.

A proposer can abandon a proposal at any point, provided it never reuses its number. Different proposers draw numbers from disjoint sets (for example, a counter paired with the proposer's identifier), and each proposer keeps the highest number it has tried on stable storage.

### Acceptor behavior

An acceptor can ignore any request without compromising safety. It may always respond to a *prepare* request, and it may accept a proposal under one rule.

#### P1a: An acceptor can accept a proposal numbered $n$ iff it has not responded to a *prepare* request numbered greater than $n$

P1a subsumes P1. An acceptor needs to remember only the highest-numbered proposal it has accepted and the highest-numbered *prepare* request it has responded to. Because P2c must hold across failures, both are kept on stable storage, and a response is recorded there before it is sent. An acceptor that forgot its promise after a restart could accept a proposal it had promised to reject.

### The two phases

#### Phase 1

- (a) A proposer selects a proposal number $n$ and sends a *prepare* request with number $n$ to a majority of acceptors.
- (b) If an acceptor receives a *prepare* request with number $n$ greater than that of any *prepare* request to which it has already responded, it responds with a promise not to accept any more proposals numbered less than $n$, along with the highest-numbered proposal (if any) it has accepted.

#### Phase 2

- (a) If the proposer receives responses to its *prepare* request from a majority of acceptors, it sends an *accept* request to each of those acceptors with number $n$ and value $v$, where $v$ is the value of the highest-numbered proposal among the responses, or any value if the responses reported no proposals.
- (b) If an acceptor receives an *accept* request numbered $n$, it accepts the proposal unless it has already responded to a *prepare* request with a number greater than $n$.

```mermaid
sequenceDiagram
    participant P as Proposer
    participant A1 as Acceptor 1
    participant A2 as Acceptor 2
    participant A3 as Acceptor 3

    Note over P,A3: Phase 1: prepare

    P->>A1: prepare(n)
    P->>A2: prepare(n)
    P->>A3: prepare(n)

    Note right of A1: Check: is n > highest promised?<br/>If yes, promise not to accept < n

    A1-->>P: promise(n, accepted: none)
    A2-->>P: promise(n, accepted: (m, v))
    Note right of A2: Reports highest accepted proposal < n
    A3-->>P: promise(n, accepted: none)

    Note over P,A1: Majority responded. Pick v from<br/>the highest-numbered accepted<br/>proposal, or choose freely.

    Note over P,A3: Phase 2: accept

    P->>A1: accept(n, v)
    P->>A2: accept(n, v)
    P->>A3: accept(n, v)

    Note right of A1: Check: have I promised > n?<br/>If no, accept the proposal.

    A1-->>P: accepted(n, v)
    A2-->>P: accepted(n, v)
    A3-->>P: accepted(n, v)

    Note over P,A1: Majority accepted.<br/>Value v is now chosen.
```

As an optimization, an acceptor that ignores a request because it has promised a higher number can tell the proposer, which then abandons the proposal. Correctness does not depend on this.

## Learning a chosen value

Each acceptor can notify every learner whenever it accepts a proposal, which takes one message per acceptor-learner pair. Alternatively, acceptors notify a set of *distinguished* learners, which inform the others when a value is chosen; this adds a message delay, and a larger distinguished set tolerates more failures at the cost of more messages.

Because messages can be lost, a value can be chosen without any learner finding out. A learner can then have a proposer issue a new proposal, which by P2b carries the chosen value.

## Progress

Two proposers can prevent each other from completing. Proposer p completes phase 1 for $n_1$; proposer q then completes phase 1 for $n_2 > n_1$, so the acceptors ignore the accept requests of p; p then completes phase 1 for $n_3 > n_2$, and so on, with no message lost and no process failed. [[systems/distributed-systems/consensus-and-commit/paxos-intro#progress-and-duelling-proposers|Paxos introduction]] steps through this schedule.

Progress therefore requires a single *distinguished* proposer, the only one that tries to issue proposals. If it can communicate with a majority of acceptors and uses a number greater than any already used, its proposal is accepted. By [FLP](https://groups.csail.mit.edu/tds/papers/Lynch/jacm85.pdf), a reliable algorithm for electing it must use randomness or real time, such as timeouts (see [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure detectors, leases and leader election]]). Safety does not depend on the election: two proposers that both believe they are distinguished can delay progress but cannot cause two values to be chosen.

## Implementing a state machine

Clients issue commands to a cluster of servers, each a deterministic state machine, so servers that execute the same commands in the same order pass through the same states. A separate instance of Paxos runs for each position in the command sequence, and the value chosen by instance $i$ is the $i$th command. One server is elected leader and acts as the distinguished proposer in every instance; clients send it commands and it decides each command's position. If another server also believes itself leader, an instance may fail to decide, but it never chooses two commands.

The paper's example shows how the leader avoids running phase 1 per command. A newly elected leader, which as a learner knows commands 1 to 134, 138 and 139, runs phase 1 with one proposal number for instances 135 to 137 and every instance above 139. This takes one short message, because an acceptor reports more than an acknowledgment only for instances in which it has accepted a proposal. Suppose the replies fix the values of 135 and 140 and leave the rest free. The leader runs phase 2 for 135 and 140 with the reported values, and proposes a *no-op* command, which leaves the state unchanged, for 136 and 137 so that 138 to 140 can be executed. Commands from 141 onward need only phase 2. The paper notes that phase 2 has the minimum cost of any algorithm for reaching agreement in the presence of faults.

Gaps like 136 and 137 arise when a leader proposes several commands ahead and fails before all are chosen. If a leader may propose commands $i + 1$ through $i + \alpha$ once commands $1$ through $i$ are chosen, a gap of up to $\alpha - 1$ commands can arise.

## Sources

- [Paxos Made Simple](https://lamport.azurewebsites.net/pubs/paxos-simple.pdf)
- [Impossibility of Distributed Consensus with One Faulty Process](https://groups.csail.mit.edu/tds/papers/Lynch/jacm85.pdf)

## Related notes

- [[systems/distributed-systems/consensus-and-commit/paxos-intro|Paxos introduction]]
- [[systems/distributed-systems/consensus-and-commit/paxos-architecture|Paxos architecture]]
- [[systems/distributed-systems/foundations/failure-detectors-leases-leader-election|Failure detectors, leases and leader election]]
