def resolve(name, cache, ask):
    """The address of name, or None."""
    while True:
        if cache.get(name, "NONE"):
            return None
        address = cache.get(name, "A")
        if address:
            return address
        alias = cache.get(name, "CNAME")
        if alias:
            name = alias
            continue
        zone = name
        while not cache.get(zone, "NS"):
            zone = parent(zone)
        host = cache.get(zone, "NS")
        server = resolve(host, cache, ask)
        for record in ask(server, name):
            if inside(record.name, zone):
                cache.put(record)


def parent(name):
    return name.partition(".")[2] or "."


def inside(name, zone):
    if zone == ".":
        return True
    return f".{name}".endswith(f".{zone}")
