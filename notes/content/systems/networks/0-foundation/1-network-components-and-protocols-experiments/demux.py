"""Takes frames apart the way a receiving kernel does. The note prints the
part between the two rules; the frames are the recorded ones."""
import json, pathlib


def u16(b, at):
    return b[at] << 8 | b[at + 1]


def last(name):
    """A reader that keeps the bytes: nothing after it is named."""
    def reader(b):
        reader.got = bytes(b)
        return None, b""
    reader.__name__ = name
    return reader


arp, icmp = last("arp"), last("icmp")
dns_server, web_server = last("dns_server"), last("web_server")

# ----
def ethernet(b):
    return ETHERTYPES.get(u16(b, 12)), b[14:]

def ipv4(b):
    header = (b[0] & 15) * 4
    return PROTOCOLS.get(b[9]), b[header:u16(b, 2)]

def udp(b):
    return UDP_PORTS.get(u16(b, 2)), b[8:]

def tcp(b):
    header = (b[12] >> 4) * 4
    return TCP_PORTS.get(u16(b, 2)), b[header:]

def vxlan(b):
    return ethernet, b[8:]

ETHERTYPES = {0x0800: ipv4, 0x0806: arp}
PROTOCOLS  = {1: icmp, 6: tcp, 17: udp}
UDP_PORTS  = {53: dns_server, 4789: vxlan}
TCP_PORTS  = {80: web_server}

def receive(frame):
    reader, rest = ethernet, frame
    while reader:
        print(reader.__name__, end=" ")
        reader, rest = reader(rest)
# ----


if __name__ == "__main__":
    recorded = json.loads(pathlib.Path(__file__).with_name("frames.json").read_text())
    for n, name in enumerate(["dns", "web", "ping", "tunnel", "arp"], 1):
        print(n, end="  ")
        receive(bytes.fromhex(recorded["frames"][name]))
        print()
