// What Linux 6.18.44 returned for each recorded case, copied from
// namespaces-and-containers-experiments/nscap.jsonl beside the note (written by
// nscap.c). Each row is [test, subject, target, errno]: test "setns" is
// setns(fd, CLONE_NEWUSER) into the target namespace; test "read" is
// open(O_RDONLY) of a 0600 file owned by the target kuid (2000 or 100005).
// The tests check these rows against the .jsonl file and the model against
// every row.

export type Recorded = [test: "setns" | "read", subject: string, target: string, errno: number];

export const RECORDED: Recorded[] = [
  ["setns", "root in init", "U1", 0],
  ["setns", "root in init", "U2", 0],
  ["setns", "root in init", "W", 0],
  ["setns", "root in init without CAP_SYS_ADMIN", "U1", 1],
  ["setns", "root in init without CAP_SYS_ADMIN", "U2", 1],
  ["setns", "root in init without CAP_SYS_ADMIN", "W", 0],
  ["setns", "UID 1000 in init", "U1", 0],
  ["setns", "UID 1000 in init", "U2", 0],
  ["setns", "UID 1000 in init", "W", 1],
  ["setns", "UID 1001 in init", "U1", 1],
  ["setns", "UID 1001 in init", "U2", 1],
  ["setns", "UID 1001 in init", "W", 1],
  ["setns", "root in U1", "U1", 22],
  ["setns", "root in U1", "U2", 0],
  ["setns", "root in U1", "W", 1],
  ["setns", "root in U1 without CAP_SYS_ADMIN", "U1", 22],
  ["setns", "root in U1 without CAP_SYS_ADMIN", "U2", 0],
  ["setns", "root in U1 without CAP_SYS_ADMIN", "W", 1],
  ["setns", "root in U2", "U1", 1],
  ["setns", "root in U2", "U2", 22],
  ["setns", "root in U2", "W", 1],
  ["setns", "root in W", "U1", 1],
  ["setns", "root in W", "U2", 1],
  ["setns", "root in W", "W", 22],
  ["read", "root in init", "2000", 0],
  ["read", "root in init", "100005", 0],
  ["read", "UID 1000 in init", "2000", 13],
  ["read", "UID 1000 in init", "100005", 13],
  ["read", "root in U1", "2000", 13],
  ["read", "root in U1", "100005", 13],
  ["read", "root in W", "2000", 13],
  ["read", "root in W", "100005", 0],
];
