"""Minimal reader for raw BTF blobs (as in /sys/kernel/btf/vmlinux): types, names, struct members."""
import struct
KINDS = {1:"int",2:"ptr",3:"array",4:"struct",5:"union",6:"enum",7:"fwd",8:"typedef",9:"volatile",10:"const",11:"restrict",
         12:"func",13:"func_proto",14:"var",15:"datasec",16:"float",17:"decl_tag",18:"type_tag",19:"enum64"}
class BTF:
    def __init__(self, path):
        d = open(path, "rb").read()
        magic, ver, flags, hdr_len, toff, tlen, soff, slen = struct.unpack_from("<HBBIIIII", d, 0)
        assert magic == 0xEB9F
        self.raw_size = len(d); self.type_bytes = tlen; self.str_bytes = slen
        self.strs = d[hdr_len + soff: hdr_len + soff + slen]
        t = d[hdr_len + toff: hdr_len + toff + tlen]
        self.types = [None]; p = 0
        while p < len(t):
            name_off, info, size_type = struct.unpack_from("<III", t, p); p += 12
            kind = (info >> 24) & 0x1f; vlen = info & 0xffff; kflag = info >> 31
            ty = {"kind": KINDS.get(kind, kind), "name": self.s(name_off), "size_type": size_type, "vlen": vlen, "kflag": kflag}
            if kind == 1: p += 4
            elif kind == 3: ty["elem"], ty["index"], ty["nelems"] = struct.unpack_from("<III", t, p); p += 12
            elif kind in (4, 5):
                ms = []
                for _ in range(vlen):
                    n, typ, off = struct.unpack_from("<III", t, p); p += 12
                    ms.append((self.s(n), typ, (off & 0xffffff) if kflag else off))
                ty["members"] = ms
            elif kind == 6: p += 8 * vlen
            elif kind == 13: p += 8 * vlen
            elif kind == 14: p += 4
            elif kind == 15: p += 12 * vlen
            elif kind == 17: p += 4
            elif kind == 19: p += 12 * vlen
            self.types.append(ty)
        self.by_name = {}
        for i, ty in enumerate(self.types[1:], 1):
            if ty["name"]: self.by_name.setdefault((ty["kind"], ty["name"]), i)
    def s(self, off):
        e = self.strs.index(b"\0", off); return self.strs[off:e].decode()
    def strip(self, tid):
        while self.types[tid]["kind"] in ("typedef", "volatile", "const", "restrict", "type_tag"):
            tid = self.types[tid]["size_type"]
        return tid
    def tname(self, tid, depth=0):
        if tid == 0: return "void"
        ty = self.types[tid]; k = ty["kind"]
        if k == "ptr": return self.tname(ty["size_type"], depth + 1) + " *"
        if k == "array": return f'{self.tname(ty["elem"])}[{ty["nelems"]}]'
        if k in ("const", "volatile"): return f'{k} {self.tname(ty["size_type"])}'
        if k in ("struct", "union", "enum"): return f'{k} {ty["name"] or "(anon)"}'
        return ty["name"] or k
    def struct(self, name):
        return self.types[self.by_name[("struct", name)]]
