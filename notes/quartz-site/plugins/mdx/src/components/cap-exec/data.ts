// The 26 execve cases recorded on Linux 6.18.44 by matrix.py, launch.c and
// report.c (identity-and-capabilities-experiments/execve-matrix.json beside
// the note), one row each, written by a short Python script that flattens the
// JSON. The test checks every row against test/cap-exec.fixture.json, a copy
// of that file. Masks are hexadecimal as /proc/self/status prints them.
//
// [key, name, ruid, euid, CapInh, CapPrm, CapEff, CapBnd, CapAmb, no_new_privs, SECBIT_NOROOT,
//  file, set-user-ID owner (-1 = none), fP, fI, fE,
//  after: execve errno, or [CapInh, CapPrm, CapEff, CapBnd, CapAmb, ruid, euid, suid]]

export const KERNEL = "Linux 6.18.44";

export type Row = [
  string, string, number, number, string, string, string, string, string, number, number,
  string, number, string, string, number,
  number | [string, string, string, string, string, number, number, number],
];

export const ROWS: Row[] = [
  ["root-plain", "root runs a plain binary", 0, 0, "0", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 0, 0, "plain", -1, "0", "0", 0, ["0", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 0, 0, 0]],
  ["root-no-sysadmin", "root without CAP_SYS_ADMIN in the bounding set", 0, 0, "0", "1fffedfffff", "1fffedfffff", "1fffedfffff", "0", 0, 0, "plain", -1, "0", "0", 0, ["0", "1fffedfffff", "1fffedfffff", "1fffedfffff", "0", 0, 0, 0]],
  ["root-noroot", "root with SECBIT_NOROOT", 0, 0, "0", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 0, 1, "plain", -1, "0", "0", 0, ["0", "0", "0", "1fffeffffff", "0", 0, 0, 0]],
  ["root-fcap", "root runs a binary with file capabilities", 0, 0, "0", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 0, 0, "fcap_raw_ep", -1, "2000", "0", 1, ["0", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 0, 0, 0]],
  ["ruid0-euid1000", "real UID 0, effective UID 1000", 0, 1000, "0", "1fffeffffff", "0", "1fffeffffff", "0", 0, 0, "plain", -1, "0", "0", 0, ["0", "1fffeffffff", "0", "1fffeffffff", "0", 0, 1000, 1000]],
  ["root-suid-nobody", "root runs a set-user-ID binary owned by nobody", 0, 0, "0", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 0, 0, "suid_nobody", 65534, "0", "0", 0, ["0", "1fffeffffff", "0", "1fffeffffff", "0", 0, 65534, 65534]],
  ["user-plain", "user runs a plain binary", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 0, "plain", -1, "0", "0", 0, ["0", "0", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["user-perm-raw", "user with permitted CAP_NET_RAW, no ambient", 1000, 1000, "0", "2000", "2000", "1fffeffffff", "0", 0, 0, "plain", -1, "0", "0", 0, ["0", "0", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["user-suid-root", "user runs a set-user-ID-root binary", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 0, "suid_root", 0, "0", "0", 0, ["0", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 1000, 0, 0]],
  ["suid-root-nnp", "set-user-ID-root under no_new_privs", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 1, 0, "suid_root", 0, "0", "0", 0, ["0", "0", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["suid-root-no-sysadmin", "set-user-ID-root without CAP_SYS_ADMIN in the bounding set", 1000, 1000, "0", "0", "0", "1fffedfffff", "0", 0, 0, "suid_root", 0, "0", "0", 0, ["0", "1fffedfffff", "1fffedfffff", "1fffedfffff", "0", 1000, 0, 0]],
  ["suid-root-noroot", "set-user-ID-root with SECBIT_NOROOT", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 1, "suid_root", 0, "0", "0", 0, ["0", "0", "0", "1fffeffffff", "0", 1000, 0, 0]],
  ["user-raw-ep", "user runs cap_net_raw=ep", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 0, "fcap_raw_ep", -1, "2000", "0", 1, ["0", "2000", "2000", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["user-raw-p", "user runs cap_net_raw=p", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 0, "fcap_raw_p", -1, "2000", "0", 0, ["0", "2000", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["raw-ep-no-bset", "cap_net_raw=ep with CAP_NET_RAW dropped from the bounding set", 1000, 1000, "0", "0", "0", "1fffeffdfff", "0", 0, 0, "fcap_raw_ep", -1, "2000", "0", 1, 1],
  ["raw-p-no-bset", "cap_net_raw=p with CAP_NET_RAW dropped from the bounding set", 1000, 1000, "0", "0", "0", "1fffeffdfff", "0", 0, 0, "fcap_raw_p", -1, "2000", "0", 0, ["0", "0", "0", "1fffeffdfff", "0", 1000, 1000, 1000]],
  ["raw-ep-nnp", "cap_net_raw=ep under no_new_privs", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 1, 0, "fcap_raw_ep", -1, "2000", "0", 1, ["0", "0", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["user-all-ep", "user runs =ep (every capability)", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 0, "fcap_all_ep", -1, "1ffffffffff", "0", 1, 1],
  ["ambient-plain", "ambient CAP_NET_RAW, plain binary", 1000, 1000, "2000", "2000", "0", "1fffeffffff", "2000", 0, 0, "plain", -1, "0", "0", 0, ["2000", "2000", "2000", "1fffeffffff", "2000", 1000, 1000, 1000]],
  ["ambient-nnp", "ambient CAP_NET_RAW under no_new_privs", 1000, 1000, "2000", "2000", "0", "1fffeffffff", "2000", 1, 0, "plain", -1, "0", "0", 0, ["2000", "2000", "2000", "1fffeffffff", "2000", 1000, 1000, 1000]],
  ["ambient-fcap", "ambient CAP_NET_RAW, binary with file capabilities", 1000, 1000, "2000", "2000", "0", "1fffeffffff", "2000", 0, 0, "fcap_raw_p", -1, "2000", "0", 0, ["2000", "2000", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["ambient-suid-root", "ambient CAP_NET_RAW, set-user-ID-root binary", 1000, 1000, "2000", "2000", "0", "1fffeffffff", "2000", 0, 0, "suid_root", 0, "0", "0", 0, ["2000", "1fffeffffff", "1fffeffffff", "1fffeffffff", "0", 1000, 0, 0]],
  ["inh-admin-i", "inheritable CAP_NET_ADMIN, cap_net_admin=i", 1000, 1000, "1000", "1000", "0", "1fffeffffff", "0", 0, 0, "fcap_admin_i", -1, "0", "1000", 0, ["1000", "1000", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["no-inh-admin-i", "no inheritable, cap_net_admin=i", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 0, "fcap_admin_i", -1, "0", "1000", 0, ["0", "0", "0", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["inh-raw-ei", "inheritable CAP_NET_RAW, cap_net_raw=ei", 1000, 1000, "2000", "2000", "0", "1fffeffffff", "0", 0, 0, "fcap_raw_ei", -1, "0", "2000", 1, ["2000", "2000", "2000", "1fffeffffff", "0", 1000, 1000, 1000]],
  ["suid-root-raw-ep", "set-user-ID-root binary that also has cap_net_raw=ep", 1000, 1000, "0", "0", "0", "1fffeffffff", "0", 0, 0, "fcap_suid_raw_ep", 0, "2000", "0", 1, ["0", "2000", "2000", "1fffeffffff", "0", 1000, 0, 0]],
];
