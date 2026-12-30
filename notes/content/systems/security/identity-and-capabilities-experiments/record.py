"""Who can bind port 80 after each way of starting the server. Run as root: python3 record.py
Writes trees.json. The compiled copies, one of them set-user-ID root, live in a fresh directory that is removed at the end."""
import json, os, platform, shutil, socket, subprocess, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
T = tempfile.mkdtemp(prefix="handover-", dir="/tmp")
FILES = {"plain": {}, "ep": {"cap": "cap_net_bind_service=ep"}, "ei": {"cap": "cap_net_bind_service=ei"}, "suid": {"mode": 0o4755}}


def run(*cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
    assert r.returncode == 0, (cmd, r.stderr)
    return [json.loads(line) for line in r.stdout.splitlines()]


try:
    os.chmod(T, 0o755)
    owned = f"{T}/owned"
    os.close(os.open(owned, os.O_CREAT | os.O_WRONLY, 0o600))
    for src, define in (("start", []), ("launch80", []), ("node", [f'-DOWNED="{owned}"'])):
        subprocess.run(["gcc", "-O1", "-Wall", *define, "-o", f"{T}/{src}", f"{HERE}/{src}.c"], check=True)
    for name, f in FILES.items():
        shutil.copy(f"{T}/node", f"{T}/{name}")
        os.chmod(f"{T}/{name}", f.get("mode", 0o755))
        if "cap" in f:
            subprocess.run(["setcap", f["cap"], f"{T}/{name}"], check=True)
    chain = [f"{T}/plain", f"{T}/suid"]  # the helper, then the set-user-ID root tool
    trees = {}
    for who in ("root", "nothing", "holds", "inherit", "ambient"):
        for file in FILES:
            for nnp in "01":
                trees[f"{who}/{file}/{nnp}"] = run(f"{T}/start", who, nnp, "0", f"{T}/{file}", *chain)
    noor = {file: run(f"{T}/start", "noor", "0", "0", f"{T}/{file}")[0] for file in FILES}
    bounded = {who: run(f"{T}/start", who, "0", "1", f"{T}/plain", *chain) for who in ("nothing", "ambient")}
    launch80 = run(f"{T}/launch80", f"{T}/plain", *chain)

    # The other way: bind first, then give up everything and pass on the open socket.
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("127.0.0.1", 80))
    s.listen()
    code = f"import os, socket; c = socket.socket(fileno={s.fileno()}).accept()[0]; c.send(open('/proc/self/status').read().encode())"
    p = subprocess.Popen([f"{T}/start", "nothing", "1", "0", shutil.which("python3"), "-c", code], pass_fds=[s.fileno()])
    c = socket.create_connection(("127.0.0.1", 80), timeout=10)
    said = b"".join(iter(lambda: c.recv(4096), b"")).decode()
    assert p.wait(10) == 0
    passed = {line.split(":")[0]: line.split()[1] for line in said.splitlines() if line.startswith(("Uid", "CapPrm", "CapEff", "NoNewPrivs"))}
finally:
    shutil.rmtree(T)

out = {"kernel": platform.release().split("-")[0], "trees": trees, "noor": noor, "bounded": bounded, "launch80": launch80, "passed_socket": passed}
with open(f"{HERE}/trees.json", "w") as f:
    f.write(json.dumps(out).replace('"trees": {', '"trees": {\n').replace("}], ", "}],\n").replace('"noor"', '\n"noor"') + "\n")
n = lambda p: bin(int(p["Prm"], 16)).count("1") if "Prm" in p else p
for k, v in trees.items():
    print(f"{k:18s}", [(n(p), p.get("euid"), p.get("secure"), p.get("bind80")) for p in v])
print("noor", {k: (n(v), v["euid"], v["secure"], v["bind80"]) for k, v in noor.items()})
print("bounded", bounded, "\nlaunch80", launch80, "\npassed", passed)
