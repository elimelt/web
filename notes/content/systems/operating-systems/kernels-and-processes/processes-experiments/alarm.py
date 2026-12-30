import os, signal, sys

def ring(signum, frame):
    print("ring")

if "handler" in sys.argv:
    signal.signal(signal.SIGALRM, ring)
if "ignore" in sys.argv:
    signal.signal(signal.SIGALRM, signal.SIG_IGN)

signal.alarm(3)
os.execvp("sleep", ["sleep", "60"])
