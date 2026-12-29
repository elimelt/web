"""A DHCP client and server in network namespaces, recorded with tcpdump.

Client and server are both systemd-networkd (version 255 when this was run),
each in its own namespace with a private /run/systemd and configuration.

    sudo python3 lab.py exchange           # the first four messages, in full
    sudo python3 lab.py outage 600 20 700  # a 600 s lease, server down from
                                           # 20 s to 700 s after the start
    sudo python3 lab.py second 600 20 640  # the same, and a second server on
                                           # the link that starts at 20 s
                                           # and stays up; it has the same
                                           # addresses to give out, and no
                                           # record of the first one's leases

The server process is killed; its machine and address stay.

Every packet goes to raw/<name>.txt as tcpdump -v prints it, with its time.
The namespaces start with "dhcp-" and are removed at the end. Logs and
configuration stay in /tmp/dhcp and /tmp/dhcp-*.
"""
import os
import signal
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
NETWORKD = "/lib/systemd/systemd-networkd"
os.makedirs("/tmp/dhcp", exist_ok=True)  # the logs of every networkd


def sh(cmd, check=True):
    return subprocess.run(cmd, shell=True, check=check, text=True, capture_output=True).stdout


def host(tag, name, port, mac):
    """A namespace with one interface, eth0, plugged into the bridge."""
    ns = f"dhcp-{tag}-{name}"
    sh(f"ip netns add {ns}")
    sh(f"ip link add dh{tag}{port} type veth peer name eth0 netns {ns}")
    sh(f"ip link set dh{tag}{port} netns dhcp-{tag}-lan")
    sh(f"ip -n dhcp-{tag}-lan link set dh{tag}{port} master br0 up")
    sh(f"ip -n {ns} link set eth0 address {mac}")
    sh(f"ip -n {ns} link set lo up; ip -n {ns} link set eth0 up")
    return ns


def networkd(ns, config, log):
    """Reads config, sees no other networkd, and finds eth0 already set up by udev."""
    d = tempfile.mkdtemp(prefix="dhcp-")
    with open(f"{d}/10-eth0.network", "w") as f:
        f.write(config)
    script = (
        "mount --make-rprivate / && mount -o remount,ro /sys && "
        "mount -t tmpfs none /run/systemd && mkdir -p /run/systemd/netif/links /run/systemd/netif/leases /run/systemd/network && chown -R systemd-network: /run/systemd && "
        "mount -t tmpfs none /run/udev && mkdir /run/udev/data && echo I:1 > /run/udev/data/n$(cat /sys/class/net/eth0/ifindex) && "
        f"cp {d}/10-eth0.network /run/systemd/network/ && exec env SYSTEMD_LOG_LEVEL=debug SYSTEMD_LOG_TARGET=console {NETWORKD}"
    )
    return subprocess.Popen(["ip", "netns", "exec", ns, "unshare", "-m", "sh", "-c", script], stdout=open(log, "w"), stderr=subprocess.STDOUT)


def server_config(address, lease, rapid="no", router="192.168.1.1"):
    return f"""[Match]
Name=eth0
[Network]
Address={address}/24
DHCPServer=yes
LinkLocalAddressing=no
IPv6AcceptRA=no
[DHCPServer]
PoolOffset=50
PoolSize=20
RapidCommit={rapid}
DefaultLeaseTimeSec={lease}
MaxLeaseTimeSec={lease}
EmitDNS=yes
DNS={router}
EmitRouter=yes
Router={router}
"""


CLIENT = """[Match]
Name=eth0
[Network]
DHCP=ipv4
LinkLocalAddressing=no
IPv6AcceptRA=no
"""


def main():
    kind = sys.argv[1]
    lease = int(sys.argv[2]) if len(sys.argv) > 2 else 86400
    down = float(sys.argv[3]) if len(sys.argv) > 3 else None
    back = float(sys.argv[4]) if len(sys.argv) > 4 else None
    name = kind if down is None else f"{kind}-{lease}-{back:.0f}"
    tag = kind[0] if down is None else f"{kind[0]}{lease}x{back:.0f}"
    procs = []
    try:
        sh(f"ip netns add dhcp-{tag}-lan")
        sh(f"ip -n dhcp-{tag}-lan link add br0 type bridge forward_delay 0")
        sh(f"ip -n dhcp-{tag}-lan link set br0 up")
        one = host(tag, "one", 1, "02:00:00:00:00:01")
        two = host(tag, "two", 2, "02:00:00:00:00:02")
        pc = host(tag, "pc", 3, "02:00:00:00:00:57")
        dump = subprocess.Popen(["ip", "netns", "exec", pc, "tcpdump", "-i", "eth0", "-l", "-e", "-n", "-tt", "-v", "arp or port 67 or port 68"], stdout=open(f"{HERE}/raw/{name}.txt", "w"), stderr=open("/tmp/dhcp/tcpdump.err", "w"))
        procs.append(dump)
        serve = lambda: networkd(one, server_config("192.168.1.1", lease), f"/tmp/dhcp/{name}-one.log")
        first = serve()
        procs.append(first)
        time.sleep(4)
        start = time.time()
        client = networkd(pc, CLIENT, f"/tmp/dhcp/{name}-pc.log")
        procs.append(client)
        events = [f"client started {start:.3f}"]
        if down is None:
            time.sleep(12)
        else:
            time.sleep(down)
            first.send_signal(signal.SIGKILL)
            first.wait()
            events.append(f"server down {time.time():.3f}")
            if kind == "second":
                procs.append(networkd(two, server_config("192.168.1.2", lease), f"/tmp/dhcp/{name}-two.log"))
            time.sleep(back - down)
            procs.append(serve())
            events.append(f"server back {time.time():.3f}")
            time.sleep(90)
        events.append(sh(f"ip -n {pc} -4 addr show eth0").strip())
        with open(f"{HERE}/raw/{name}.events.txt", "w") as f:
            f.write("\n".join(events) + "\n")
    finally:
        for p in procs:
            p.terminate()
        time.sleep(1)
        for ns in ("one", "two", "pc", "lan"):
            sh(f"ip netns del dhcp-{tag}-{ns}", check=False)


if __name__ == "__main__":
    main()
