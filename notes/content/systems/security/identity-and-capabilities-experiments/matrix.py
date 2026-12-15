"""Runs each execve scenario through ./launch on this kernel and records the
process state before execve and the target's state after it."""
import json, subprocess, sys
FULL = 0x1fffeffffff  # this machine's bounding set: every capability except CAP_SYS_RESOURCE (24)
RAW, ADMIN, SYS_ADMIN = 1 << 13, 1 << 12, 1 << 21
S = [
  # name, ruid, euid, inh, perm, eff, bset, amb, flags, target
  ("root runs a plain binary", 0, 0, 0, FULL, FULL, FULL, 0, "", "plain"),
  ("root without CAP_SYS_ADMIN in the bounding set", 0, 0, 0, FULL & ~SYS_ADMIN, FULL & ~SYS_ADMIN, FULL & ~SYS_ADMIN, 0, "", "plain"),
  ("root with SECBIT_NOROOT", 0, 0, 0, FULL, FULL, FULL, 0, "r", "plain"),
  ("root runs a binary with file capabilities", 0, 0, 0, FULL, FULL, FULL, 0, "", "fcap_raw_ep"),
  ("real UID 0, effective UID 1000", 0, 1000, 0, FULL, 0, FULL, 0, "", "plain"),
  ("root runs a set-user-ID binary owned by nobody", 0, 0, 0, FULL, FULL, FULL, 0, "", "suid_nobody"),
  ("user runs a plain binary", 1000, 1000, 0, 0, 0, FULL, 0, "", "plain"),
  ("user with permitted CAP_NET_RAW, no ambient", 1000, 1000, 0, RAW, RAW, FULL, 0, "", "plain"),
  ("user runs a set-user-ID-root binary", 1000, 1000, 0, 0, 0, FULL, 0, "", "suid_root"),
  ("set-user-ID-root under no_new_privs", 1000, 1000, 0, 0, 0, FULL, 0, "n", "suid_root"),
  ("set-user-ID-root without CAP_SYS_ADMIN in the bounding set", 1000, 1000, 0, 0, 0, FULL & ~SYS_ADMIN, 0, "", "suid_root"),
  ("set-user-ID-root with SECBIT_NOROOT", 1000, 1000, 0, 0, 0, FULL, 0, "r", "suid_root"),
  ("user runs cap_net_raw=ep", 1000, 1000, 0, 0, 0, FULL, 0, "", "fcap_raw_ep"),
  ("user runs cap_net_raw=p", 1000, 1000, 0, 0, 0, FULL, 0, "", "fcap_raw_p"),
  ("cap_net_raw=ep with CAP_NET_RAW dropped from the bounding set", 1000, 1000, 0, 0, 0, FULL & ~RAW, 0, "", "fcap_raw_ep"),
  ("cap_net_raw=p with CAP_NET_RAW dropped from the bounding set", 1000, 1000, 0, 0, 0, FULL & ~RAW, 0, "", "fcap_raw_p"),
  ("cap_net_raw=ep under no_new_privs", 1000, 1000, 0, 0, 0, FULL, 0, "n", "fcap_raw_ep"),
  ("user runs =ep (every capability)", 1000, 1000, 0, 0, 0, FULL, 0, "", "fcap_all_ep"),
  ("ambient CAP_NET_RAW, plain binary", 1000, 1000, RAW, RAW, 0, FULL, RAW, "", "plain"),
  ("ambient CAP_NET_RAW under no_new_privs", 1000, 1000, RAW, RAW, 0, FULL, RAW, "n", "plain"),
  ("ambient CAP_NET_RAW, binary with file capabilities", 1000, 1000, RAW, RAW, 0, FULL, RAW, "", "fcap_raw_p"),
  ("ambient CAP_NET_RAW, set-user-ID-root binary", 1000, 1000, RAW, RAW, 0, FULL, RAW, "", "suid_root"),
  ("inheritable CAP_NET_ADMIN, cap_net_admin=i", 1000, 1000, ADMIN, ADMIN, 0, FULL, 0, "", "fcap_admin_i"),
  ("no inheritable, cap_net_admin=i", 1000, 1000, 0, 0, 0, FULL, 0, "", "fcap_admin_i"),
  ("inheritable CAP_NET_RAW, cap_net_raw=ei", 1000, 1000, RAW, RAW, 0, FULL, 0, "", "fcap_raw_ei"),
  ("set-user-ID-root binary that also has cap_net_raw=ep", 1000, 1000, 0, 0, 0, FULL, 0, "", "fcap_suid_raw_ep"),
]
files = {"plain": {}, "suid_root": {"suid": 0}, "suid_nobody": {"suid": 65534},
         "fcap_raw_ep": {"fP": RAW, "fE": True}, "fcap_raw_p": {"fP": RAW}, "fcap_admin_i": {"fI": ADMIN},
         "fcap_raw_ei": {"fI": RAW, "fE": True}, "fcap_all_ep": {"fP": (1 << 41) - 1, "fE": True},
         "fcap_suid_raw_ep": {"suid": 0, "fP": RAW, "fE": True}}
out = []
for (name, ruid, euid, inh, perm, eff, bset, amb, flags, target) in S:
    r = subprocess.run(["./launch", str(ruid), str(euid), "%x" % inh, "%x" % perm, "%x" % eff, "%x" % bset, "%x" % amb, flags or "-", "bin/" + target], capture_output=True, text=True)
    if r.returncode: sys.exit("%s: %s" % (name, r.stderr))
    after = json.loads(r.stdout.strip().splitlines()[-1])
    f = files[target]
    out.append({"name": name, "before": {"ruid": ruid, "euid": euid, "inh": "%x" % inh, "perm": "%x" % perm, "eff": "%x" % eff, "bset": "%x" % bset, "amb": "%x" % amb, "nnp": "n" in flags, "noroot": "r" in flags},
                "file": {"name": target, "suid": f.get("suid"), "fP": "%x" % f.get("fP", 0), "fI": "%x" % f.get("fI", 0), "fE": f.get("fE", False)},
                "after": after})
    print(name, "->", after)
json.dump({"kernel": "Linux 6.18.44", "cases": out}, open("execve-matrix.json", "w"), indent=1)
