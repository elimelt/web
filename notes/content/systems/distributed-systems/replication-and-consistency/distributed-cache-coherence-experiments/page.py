p, t = cache.get(k)
while t == WAIT:
  sleep(0.1)
  p, t = cache.get(k)
if p is None:
  p = db.read(k)
  cache.set(k, p, t)
