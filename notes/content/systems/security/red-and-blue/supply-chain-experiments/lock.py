"""A toy lock file: remember a package by the hash of its files."""
import hashlib


def digest(folder):
    h = hashlib.sha256()
    for path in sorted(folder.rglob("*")):
        if path.is_file():
            name = bytes(path.relative_to(folder))
            data = path.read_bytes()
            # The lengths keep a name and its contents apart.
            h.update(b"%d %d " % (len(name), len(data)))
            h.update(name + data)
    return h.hexdigest()


def lock(folder, version):
    return {"version": version, "sha256": digest(folder)}


def check(folder, entry):
    return digest(folder) == entry["sha256"]
