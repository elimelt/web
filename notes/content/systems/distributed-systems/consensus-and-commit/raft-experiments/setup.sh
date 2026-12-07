#!/bin/sh
# Builds raftbench in $BUILD (default /tmp/raftbench), outside the notes tree.
# Fetches go.etcd.io/raft/v3 v3.6.0, copies it to $BUILD/etcd-raft and applies
# etcd-raft.patch, which adds two package variables: the width of the election
# timeout randomization, and an option to keep the election timer running when
# a server adopts a higher term from a vote it rejects.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
BUILD=${BUILD:-/tmp/raftbench}
export GOTOOLCHAIN=local
mkdir -p "$BUILD"
cp "$here/main.go" "$here/go.mod" "$here/go.sum" "$BUILD/"
cd "$BUILD"
GOFLAGS=-mod=mod go mod download go.etcd.io/raft/v3@v3.6.0
src="$(go env GOMODCACHE)/go.etcd.io/raft/v3@v3.6.0"
rm -rf etcd-raft
cp -r "$src" etcd-raft
chmod -R u+w etcd-raft
patch -s -d etcd-raft -p1 < "$here/etcd-raft.patch"
go build -o raftbench .
echo "built $BUILD/raftbench"
