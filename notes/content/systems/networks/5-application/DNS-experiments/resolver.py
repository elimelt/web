def resolve(name, cache, ask):
    """The address of name, or None if it has none."""
    while True:
        if cache.get(name, "NONE"):
            return None
        if address := cache.get(name, "A"):
            return address
        if alias := cache.get(name, "CNAME"):
            name = alias
            continue
        zone = name
        while not cache.get(zone, "NS"):
            zone = parent(zone)
        server = resolve(cache.get(zone, "NS"), cache, ask)
        for record in ask(server, name):
            if inside(record.name, zone):
                cache.put(record)


def parent(name):
    return name.partition(".")[2] or "."


def inside(name, zone):
    return zone == "." or ("." + name).endswith("." + zone)
