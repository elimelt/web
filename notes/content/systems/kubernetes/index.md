---
title: Kubernetes Internals
category: Virtualization and Containers
tags:
  - kubernetes
date: 2026-12-19
updated: 2026-12-22
status: evergreen
description: "Eight notes on how Kubernetes v1.38 works inside, in the order a change travels from a stored record to a running process, each listed under a problem it explains."
authors:
  - elimelt
  - claude-opus-5-5
---

`kubectl apply` stores a record, and then its work is over. What turns that record into a running process, on a machine that nobody named?

Each part is listed under a problem it explains. After the first, take them in order or go to the problem you have.

## Start here

1. **Nothing happens after `apply`. Which program is stuck?** In [the overview](/systems/kubernetes/overview), four programs carry a Deployment to running pods, and none of them calls another. You switch one off and see which record is never written.

## From a record to a running process

2. **Why was my save refused with a 409, or my watch with a 410?** Every write takes the next position in one log. [The API server and etcd](/systems/kubernetes/api-server-and-etcd) refuse a save made from an old position, and a watch from one they have forgotten.
3. **Why did my controller start fifteen pods when I asked for five?** [Controllers](/systems/kubernetes/controllers) has you repair one until it passes six tests. Read part 2 first.
4. **Why is my pod `Pending` while CPUs are free?** Place fourteen pods yourself, then compare with [the scheduler](/systems/kubernetes/scheduler), which sees one pod at a time and doesn't move it afterwards.
5. **Why does a pod take so long to start, or to go away?** Much of the time, [the kubelet](/systems/kubernetes/kubelet-and-runtimes) is waiting for its next look at the node.

## Around the process

6. **Why is my service slow when its average CPU use is low?** A CPU limit can run out on an idle machine, as [Resources and cgroups](/systems/kubernetes/resources-and-cgroups) shows.
7. **Why do my new pods get no traffic?** A connection stays with the pod it was first given. [Networking](/systems/kubernetes/networking) needs only part 1.
8. **What stands between a pod I don't trust and its node?** [Sandboxes](/systems/kubernetes/vms-and-sandboxes) compares runc, gVisor and virtual machines by who answers the pod's system calls. Read part 5 first.

The measurements are of Kubernetes v1.38.0, on a virtual machine that couldn't start virtual machines of its own. Pods that run inside one are therefore described but not timed.
