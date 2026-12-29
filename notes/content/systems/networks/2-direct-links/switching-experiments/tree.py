def choose(me, heard, cost):
    """What a switch concludes from what it has heard.

    me     its own ID
    heard  port: (root, distance, sender, sender's port)
    cost   port: cost of the cable on that port
    """
    routes = [
        (root, distance + cost[port], sender, theirs, port)
        for port, (root, distance, sender, theirs)
        in heard.items() if root < me
    ]
    root, distance, *_, root_port = min(
        routes, default=(me, 0, me, 0, None))

    role = {}
    for port in cost:
        say = (root, distance, me, port)
        if port == root_port:
            role[port] = "root port"
        elif port not in heard or say < heard[port]:
            role[port] = "designated"
        else:
            role[port] = "blocked"
    return root, distance, role
