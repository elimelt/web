---
title: Kubernetes Internals
category: Systems
tags:
  - kubernetes
  - distributed systems
  - containers
  - linux
  - virtualization
date: 2026-12-19
status: evergreen
description: "An eight-part series on how Kubernetes v1.38 works inside, from the declarative API and its control loops to the API server and etcd, informers and the workqueue, the scheduler, the kubelet and container runtimes, cgroups and CPU throttling, Services and kube-proxy, and sandboxed runtimes and virtual machines, with each part measured on a real single-node cluster."
authors:
  - elimelt
sources:
  - title: "Burns, Grant, Oppenheimer, Brewer and Wilkes (2016), Borg, Omega, and Kubernetes, ACM Queue 14(1)"
    url: https://doi.org/10.1145/2898442.2898444
    type: paper
  - title: "Verma et al. (2015), Large-scale cluster management at Google with Borg, EuroSys"
    url: https://doi.org/10.1145/2741948.2741964
    type: paper
  - title: "Kubernetes documentation, Cluster Architecture"
    url: https://kubernetes.io/docs/concepts/architecture/
    type: documentation
  - title: "Kubernetes v1.38 release announcement"
    url: https://kubernetes.io/blog/2026/12/16/kubernetes-v1-38-release/
    type: article
---

Kubernetes is a system for running containerized workloads on a cluster of machines, built as a declarative API stored in etcd and a set of independent control loops, each of which reads the desired state of some objects from the API server and acts to make the observed state match it. Nothing in the system calls anything else directly: the scheduler, the controllers, the kubelet on every node and any extension coordinate only by reading and writing objects through the API server and watching for changes.

That design comes from Google's Borg and Omega ([Burns et al. 2016](https://doi.org/10.1145/2898442.2898444)), and most of the system's behavior follows from it. A `kubectl apply` of a three-replica Deployment produced 27 or 28 object writes from five different components on the test cluster, and the resulting pods reached Ready in 0.7 to 1.2 s. Each part below takes one of those components or one of the kernel mechanisms underneath them, explains the problem it solves and what it costs, and measures it.

The measurements come from one 4-vCPU virtual machine running the official Kubernetes v1.38.0 binaries, etcd 3.7.3, containerd 2.4.2 with runc 1.5.3, and gVisor, with a single node and private control planes for the experiments that needed thousands of objects or fake nodes. The machine had no `/dev/kvm`, so Kata Containers, Firecracker and KubeVirt are described rather than run; its CPU and memory controllers were mounted as cgroup v1, and it withheld the capability to lower OOM scores. Each part's collapsed "How this was measured" section states where these limits affect a number.

## Series

1. [[systems/kubernetes/overview|Architecture and the reconciliation model]]: objects, spec and status, level-triggered control loops, and the recorded cascade of writes from `kubectl apply` of a Deployment through a rolling update, with a startup breakdown over 90 pods.
2. [[systems/kubernetes/api-server-and-etcd|The API server and etcd]]: the request pipeline, API Priority and Fairness, the etcd keyspace and MVCC revisions as resource versions, optimistic concurrency and 409 Conflict, the watch cache, compaction and 410 Gone, and measured etcd writes, 50,000-object lists and watch fan-out.
3. [[systems/kubernetes/controllers|Controllers, informers and reconciliation]]: reflectors and streaming lists, the FIFO and indexer, the workqueue and its rate limiters, conflicts and retries, owner references and garbage collection, and leader election, with measured coalescing, conflict rates and failover times.
4. [[systems/kubernetes/scheduler|The scheduler]]: the scheduling framework, queues, Filter and Score plugins and their weights, node sampling, preemption and workload-aware scheduling, with throughput measured on up to 5,000 fake nodes and the real scheduler's scores reproduced exactly.
5. [[systems/kubernetes/kubelet-and-runtimes|The kubelet, CRI and container runtimes]]: the sync loop and pod workers, PLEG, the CRI calls, containerd's shims and network namespaces, what runc does on create and start, and where 485 ms of pod start time goes.
6. [[systems/kubernetes/resources-and-cgroups|Resources, QoS and cgroups]]: requests and limits as cgroup settings, the shares-to-weight conversion, CFS bandwidth throttling of multi-threaded bursts, memory limits and the OOM killer, eviction, and in-place resize.
7. [[systems/kubernetes/networking|Networking: CNI, Services and kube-proxy]]: the pod network model, CNI, Services and EndpointSlices, kube-proxy's iptables and nftables modes measured at up to 10,000 Services, conntrack, eBPF dataplanes and DNS search paths.
8. [[systems/kubernetes/vms-and-sandboxes|Sandboxed runtimes and virtual machines]]: RuntimeClass and pod overhead, gVisor's platforms and their measured system-call costs, Kata Containers, Firecracker, KubeVirt and confidential containers.

The series assumes the mechanisms covered elsewhere on the site: [[systems/security/namespaces-and-containers|namespaces and containers]] and [[systems/security/seccomp|seccomp]] for what a container is to the kernel, the [[systems/operating-systems/virtualization/index|virtualization series]] for what a VM-based runtime costs, [[systems/distributed-systems/consensus-and-commit/raft|Raft]] for how etcd replicates, and [[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|cluster scheduling and DRF]] for the allocation problem the scheduler approximates.
