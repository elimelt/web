def choose(me, heard, cost):
    """What a switch makes of the best message on each port.

    me     its own ID
    heard  port: (root, distance, sender, sender's port)
    cost   port: cost of the cable on that port
    """
    root, distance, root_port = me, 0, None
    routes = [
        (r, away + cost[port], sender, theirs, port)
        for port, (r, away, sender, theirs)
        in heard.items()
    ]
    if routes and min(routes)[0] < me:
        root, distance, *_, root_port = min(routes)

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
