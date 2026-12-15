import json, socket, time
class QMP:
    def __init__(s, path, timeout=30):
        t0=time.time()
        while True:
            try:
                s.sk=socket.socket(socket.AF_UNIX); s.sk.connect(path); break
            except OSError:
                if time.time()-t0>timeout: raise
                time.sleep(0.2)
        s.f=s.sk.makefile('rw'); json.loads(s.f.readline()); s.cmd('qmp_capabilities')
    def cmd(s, name, **args):
        s.f.write(json.dumps({'execute':name,'arguments':args})+'\n'); s.f.flush()
        while True:
            r=json.loads(s.f.readline())
            if 'event' in r: continue
            if 'error' in r: raise RuntimeError(r['error'])
            return r['return']
    def hmp(s, line): return s.cmd('human-monitor-command', **{'command-line':line})
