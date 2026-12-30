"""Reads a Linux guest's process list out of its physical memory, with no help from the guest."""

FRAME = 0x000FFFFFFFFFF000


def translate(word, cr3, va):
    """A guest virtual address to a physical one."""
    table = cr3 & FRAME & ~0x1000
    for shift in (48, 39, 30, 21, 12):
        slot = va >> shift & 511
        entry = word(table + slot * 8)
        if not entry & 1:
            raise LookupError(hex(va))
        if shift in (30, 21) and entry & 0x80:
            inside = (1 << shift) - 1
            return entry & FRAME & ~inside | va & inside
        table = entry & FRAME
    return table | va & 4095


def processes(word, cr3, init_task, offset):
    """Follows the task list once around."""
    def read(va):
        return word(translate(word, cr3, va))

    head = init_task + offset["tasks"]
    link = read(head)
    while link != head:
        task = link - offset["tasks"]
        pid = read(task + offset["pid"]) & 0xFFFFFFFF
        name = read(task + offset["comm"])
        yield pid, name.to_bytes(8, "little"), task
        link = read(link)
