---
title: Kubernetes Internals
category: Virtualization and Containers
tags:
  - kubernetes
date: 2026-12-19
updated: 2026-12-22
status: evergreen
description: "Eight notes on the internals of Kubernetes v1.38: components, API server and etcd, controllers, scheduler, kubelet, resource limits, networking and sandboxes, with the order to read them in."
authors:
  - elimelt
  - claude-opus-5-5
---

Kubernetes stores the desired state of a cluster as records, and separate programs act on them. Parts 1 to 5 follow a change from `kubectl apply` to a running container. Parts 6 to 8 cover the container's resources, network and isolation. Read part 1 first.

<span id="start-here"></span>

<span id="from-a-record-to-a-running-process"></span>

## From a stored record to a running pod

1. [Overview](/systems/kubernetes/overview): how four programs turn a Deployment into running pods (groups of containers) by writing records, and how to find the one that is stuck.
2. [API server and etcd](/systems/kubernetes/api-server-and-etcd): resource versions, watches, and the causes of status 409 (conflict) on a write and 410 (gone) on a watch.
3. [Controllers](/systems/kubernetes/controllers): how reading from a stale cache makes a simple controller create fifteen pods instead of five, and two fixes. Read part 2 first.
4. [Scheduler](/systems/kubernetes/scheduler): filtering and scoring nodes for one pod at a time, which can leave a pod `Pending` while CPUs are free.
5. [Kubelet and runtimes](/systems/kubernetes/kubelet-and-runtimes): how pods are started and deleted, and how much of the delay comes from polling.

<span id="around-the-process"></span>

## Resources, network and isolation

6. [Resources and cgroups](/systems/kubernetes/resources-and-cgroups): how the kernel enforces requests and limits, including CPU throttling at low average use.
7. [Networking](/systems/kubernetes/networking): how kube-proxy maps a Service's address to pods, and why open connections stay with their pod when new ones are added.
8. [VMs and sandboxes](/systems/kubernetes/vms-and-sandboxes): runc, gVisor and per-pod virtual machines, compared by which kernel answers a container's system calls. Read part 5 first.

The measurements were made with Kubernetes v1.38.0 on a virtual machine without nested virtualization. Per-pod virtual machines are therefore described but not timed.
