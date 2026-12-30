import sys

disk = open(sys.argv[1], "rb")

def block(n):
    print(n, end=" ")
    disk.seek(n * 4096)
    return disk.read(4096)

def num(b, at, size=4):
    return int.from_bytes(b[at:at + size], "little")

superblock, groups = block(0), block(1)

def inode(n):
    group, i = divmod(n - 1, num(superblock, 1064))
    table = num(groups, group * 32 + 8)
    b = block(table + i * 256 // 4096)
    return b[i * 256 % 4096:][:256]

def data(file, i):
    # block i of a file: find the extent that covers it
    for at in range(52, 52 + 12 * num(file, 42, 2), 12):
        skip = i - num(file, at)
        if 0 <= skip < num(file, at + 4, 2):
            return block(num(file, at + 8) + skip)

def lookup(directory, name):
    at = 0
    while at < 4096:
        if directory[at + 8:][:directory[at + 6]] == name:
            return num(directory, at)
        at += num(directory, at + 4, 2)
    raise FileNotFoundError(name.decode())

n = 2
for name in sys.argv[2].encode().split(b"/")[1:]:
    n = lookup(data(inode(n), 0), name)
    print(f"-> {name.decode()} is inode {n}")
print("->", data(inode(n), 0).rstrip(b"\0").decode())
