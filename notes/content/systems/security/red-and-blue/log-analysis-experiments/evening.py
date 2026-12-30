"""One evening at a made-up map archive, played by toy programs that keep real logs.

Four services (web, login, files, proxy) run as threads and speak a one-line protocol of
their own. Staff, desk computers and one scripted visitor use them, and each service writes
down what it saw. Everything runs in a private network namespace that holds nothing but a
loopback device, so the addresses in the logs are the ones the connections really had and
no packet can leave. Three and a half hours pass in 70 seconds: the clocks run 180 times fast.

    sudo python3 evening.py       writes evening/login.txt, web.txt, files.txt and proxy.txt

The network namespace is why it wants to be root. Nothing in it is of use against a real
service: the protocol exists only here, and the visitor guesses nothing.
"""
import fcntl, hashlib, os, random, secrets, socket, struct, tempfile, threading, time
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).parent
DAY = datetime(2026, 11, 19, 18, 30, tzinfo=timezone.utc)
SPEED = 180
END = 3.5 * 3600
BEHIND = {"files": 432}  # the file server's clock is 7 min 12 s slow
WEB, LOGIN, FILES, PROXY, OUTSIDE = "10.20.0.5", "10.20.0.6", "10.20.0.7", "10.20.0.8", "192.0.2.10"
PORT = 7000
STAFF = {  # name: (desk, minute they leave it, address at home, minute they sign in from there)
    "ilka": (11, 45, None, None), "osric": (12, 20, "198.51.100.24", 62), "maelis": (13, 120, None, None),
    "corvin": (14, 30, None, None), "hesper": (15, 170, None, None), "sunniva": (16, 0, "198.51.100.77", 155),
    "tove": (17, 25, None, None), "anselm": (18, 75, None, None)}
PASSWORD = {name: secrets.token_hex(8) for name in STAFF}
PLACES = ["news.example", "weather.example", "trains.example", "paper.example", "dictionary.example"]


# ---- a network of its own, the clock, the logs

def own_network():
    os.unshare(os.CLONE_NEWNET)
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    for i, (addr, mask) in enumerate([("127.0.0.1", "255.0.0.0"), ("10.20.0.1", "255.255.0.0"), ("192.0.2.1", "255.255.255.0"),
                                      ("198.51.100.1", "255.255.255.0"), ("203.0.113.1", "255.255.255.0")]):
        name = b"lo" if i == 0 else b"lo:%d" % i
        for call, value in ((0x8916, addr), (0x891C, mask)):  # set address, set mask
            fcntl.ioctl(s, call, struct.pack("16sH2x4s8x", name, socket.AF_INET, socket.inet_aton(value)))
    fcntl.ioctl(s, 0x8914, struct.pack("16sH14x", b"lo", 0x49))  # up


def now():
    return (time.monotonic() - began) * SPEED


def until(second):
    time.sleep(max(0, second - now()) / SPEED)


def write(log, seconds, **fields):
    at = DAY + timedelta(seconds=seconds - BEHIND.get(log, 0))
    line = " ".join(f"{k}={v}" for k, v in fields.items() if v is not None)
    with lock:
        logs[log].append(f"{at:%Y-%m-%dT%H:%M:%SZ} {line}")


# ---- the toy protocol: one line of words, then a number of bytes each way

def ask(me, where, *words, up=0):
    with socket.create_connection((where, PORT), source_address=(me, 0)) as s, s.makefile("rwb") as f:
        f.write((" ".join(map(str, words)) + f" {up}\n").encode())
        send(f, up)
        head = f.readline().decode().split()
        drop(f, int(head[-1]))
        return head[:-1]


def send(f, n):
    block = bytes(65536)
    while n > 0:
        f.write(block[:n]); n -= 65536
    f.flush()


def drop(f, n):
    while n > 0:
        n -= len(f.read(min(n, 65536)))


def serve(address, handler):
    listener = socket.create_server((address, PORT), backlog=64)

    def one(conn, client):
        with conn, conn.makefile("rwb") as f:
            *words, up = f.readline().decode().split()
            reply, down = handler(client, words, int(up), f)
            f.write((" ".join(reply) + f" {down}\n").encode())
            send(f, down)

    def loop():
        while True:
            conn, (client, _) = listener.accept()
            threading.Thread(target=one, args=(conn, client), daemon=True).start()
    threading.Thread(target=loop, daemon=True).start()


# ---- the four services: each writes down what it can see, and no more

def tag(session):
    """What stands in the logs for a session. The session id itself would let a reader of the log in."""
    return "s-" + hashlib.sha256(session.encode()).hexdigest()[:6]


def login(client, words, up, f):
    _, req, user, password = words
    ok = PASSWORD.get(user) == password
    session = secrets.token_hex(16) if ok else "-"
    # A name nobody has may be a password typed into the wrong box, so it isn't kept.
    write("login", now(), req=req, by=client, user=user if user in PASSWORD else "(unknown)",
          ok="yes" if ok else "no", ses=tag(session) if ok else None)
    return [session], 0


def web(client, words, up, f):
    at, req = now(), "r-" + secrets.token_hex(3)
    do, session, *rest = words
    ses = tag(session) if session != "-" else None
    if do == "sign-in":
        [session] = ask(WEB, LOGIN, "check", req, *rest)
        write("web", at, req=req, **{"from": client}, do=do, status=403 if session == "-" else 200)
        return [session], 0
    size, desk = 9000 + len(rest[0]) * 700, None
    if do == "open-desk":
        desk, rest = rest[0], []
    elif do == "get":
        size = int(ask(WEB, FILES, "read", req, rest[0])[0])
    write("web", at, req=req, **{"from": client}, ses=ses, do=" ".join([do, *rest]), desk=desk, status=200, bytes=size)
    return ["ok"], size


def files(client, words, up, f):
    _, req, path = words
    at, size = now(), (share / path.lstrip("/")).stat().st_size
    write("files", at, req=req if req != "-" else None, client=client, read=path, bytes=size)
    return [str(size)], size


def proxy(client, words, up, f):
    at = now()
    [_, place] = words
    drop(f, up)
    [down] = ask(PROXY, OUTSIDE, "hello", up=up)
    write("proxy", at, client=client, to=place, up=up, down=down, secs=max(1, round(now() - at)))
    return ["ok"], int(down)


def outside(client, words, up, f):
    """Stands for every address on the Internet: takes the bytes and forgets them."""
    drop(f, up)
    return [str(random.randint(300, 900) if up < 1000 else random.randint(20_000, 400_000))], 0


# ---- the people and machines of an ordinary evening

def sign_in(me, name, typos=0):
    for _ in range(typos):
        ask(me, WEB, "sign-in", "-", name, "typo")
        until(now() + 9)
    return ask(me, WEB, "sign-in", "-", name, PASSWORD[name])[0]


def work(rng, me, name, start, stop, desk=None):
    """Signs in, then looks at pages, fetches files and reads the news until it's time to go."""
    until(start * 60)
    if name == "anselm":  # types the password into the name box, once
        ask(me, WEB, "sign-in", "-", PASSWORD[name], "typo")
        until(now() + 14)
    session = sign_in(me, name, typos=rng.choice([0, 0, 1, 2]))
    if desk:
        until(now() + 30)
        ask(me, WEB, "open-desk", session, desk)
    while True:
        until(now() + rng.uniform(60, 560))
        if now() > stop * 60:
            return
        kind, path = rng.random(), rng.choice(PATHS)
        if kind < 0.3:
            ask(me, WEB, "page", session, rng.choice(["/", "/orders", "/orders/late", "/catalogue"]))
        elif kind < 0.55:
            ask(me, WEB, "get", session, path)
        elif kind < 0.75 and (desk or me.startswith("10.")):
            for p in rng.sample(PATHS, rng.randint(1, 4)):
                ask(desk or me, FILES, "read", "-", p)
                until(now() + rng.uniform(5, 40))
        elif desk or me.startswith("10."):
            ask(desk or me, PROXY, "open", rng.choice(PLACES), up=rng.randint(1500, 90_000))


def desk_alone(rng, me):
    """A desk computer fetches mail every quarter of an hour, whether or not anyone is there."""
    t = rng.uniform(0, 900)
    while t < END:
        until(t)
        ask(me, PROXY, "open", "mail.example", up=rng.randint(700, 2200))
        t += 900 + rng.uniform(-5, 5)


def nightly_copy():
    until(150 * 60 + 2)
    ask(FILES, PROXY, "open", "copies.example", up=sum(p.stat().st_size for p in share.rglob("*.*")))


# ---- the visitor: a script that is given the right password after 64 wrong ones

def visitor():
    rng, me, desk = random.Random(5), "203.0.113.58", "10.20.0.17"
    until(78 * 60)
    for _ in range(64):
        ask(me, WEB, "sign-in", "-", "tove", "wrong")
        until(now() + rng.uniform(18, 29))
    session = sign_in(me, "tove")
    until(now() + 41)
    ask(me, WEB, "open-desk", session, desk)
    until(now() + 95)
    survey = [p for p in PATHS if p.startswith("/survey/")]
    for p in survey:
        ask(desk, FILES, "read", "-", p)
        until(now() + 2)
    taken = sum((share / p.lstrip("/")).stat().st_size for p in survey)
    until(now() + 170)
    for i in range(19):  # a call every five minutes; one of them carries the copy
        t = now()
        ask(desk, PROXY, "open", "tallow.example", up=rng.randint(210, 240))
        if i == 13:
            until(t + 80)
            ask(desk, PROXY, "open", "tallow.example", up=taken + 21_504)
        until(t + 300 + rng.uniform(-2, 2))
        if now() > END:
            return


if __name__ == "__main__":
    own_network()
    rng = random.Random(1312)
    logs = {"login": [], "web": [], "files": [], "proxy": []}
    lock = threading.Lock()
    with tempfile.TemporaryDirectory() as folder:
        share = Path(folder)
        PATHS = [f"/survey/sheet-{i:03}.tif" for i in range(1, 97)] + \
                [f"/orders/{n}.pdf" for n in rng.sample(range(2000, 2999), 40)] + \
                [f"/catalogue/plate-{i:02}.jpg" for i in range(1, 31)]
        for p in PATHS:
            size = rng.randint(520_000, 760_000) if "sheet" in p else rng.randint(40_000, 300_000)
            target = share / p.lstrip("/")
            target.parent.mkdir(exist_ok=True)
            with target.open("wb") as f:
                f.truncate(size)
        for address, handler in ((LOGIN, login), (WEB, web), (FILES, files), (PROXY, proxy), (OUTSIDE, outside)):
            serve(address, handler)
        began = time.monotonic()
        jobs = [threading.Thread(target=visitor), threading.Thread(target=nightly_copy)]
        for name, (desk, leaves, home, again) in STAFF.items():
            desk = f"10.20.0.{desk}"
            jobs.append(threading.Thread(target=desk_alone, args=(random.Random(name + "desk"), desk)))
            if leaves:
                jobs.append(threading.Thread(target=work, args=(random.Random(name), desk, name, random.Random(name).uniform(1, 9), leaves)))
            if home:
                jobs.append(threading.Thread(target=work, args=(random.Random(name + "home"), home, name, again, again + 45,
                                                                 desk if name == "osric" else None)))
        for j in jobs:
            j.start()
        for j in jobs:
            j.join()
    for name, lines in logs.items():
        (HERE / "evening" / f"{name}.txt").write_text("\n".join(sorted(lines)) + "\n")
        print(name, len(lines), "lines")
