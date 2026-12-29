"""Coda's cancelling rules for the operations that name files, small enough
to print. A record is (operation, object, folder, name), and objects are
numbers, so that a renamed file is still the same object. test_logs.py checks
this against cml.py, the port of Coda's own code, and replays both logs.
"""


def save(log, file):
    log[:] = [r for r in log if r[:2] != ("store", file)]
    log.append(("store", file))


def rm(log, folder, name, file):
    # for a file's last name; others are only logged
    about = [r for r in log if r[1] == file]
    if about and about[0][0] == "create":
        log[:] = [r for r in log if r[1] != file]
    else:
        log[:] = [r for r in log if r[:2] != ("store", file)]
        log.append(("remove", file, folder, name))


def rmdir(log, folder, name, dir):
    about = [r for r in log if dir in r[1:]]
    made_here = about and about[0][:2] == ("mkdir", dir)
    inside = any(dir in r[2:] for r in about)
    if made_here and not inside:
        log[:] = [r for r in log if r[1] != dir]
    else:
        log.append(("rmdir", dir, folder, name))
