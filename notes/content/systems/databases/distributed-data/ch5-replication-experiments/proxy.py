"""Copied unchanged from ../../../distributed-systems/replication-and-consistency/primary-backup-experiments/proxy.py.

Unix-socket TCP-stream proxy that delays every chunk by a fixed one-way delay.

Usage: python proxy.py LISTEN_SOCKET UPSTREAM_SOCKET DELAY_MS
Bytes are forwarded in order in both directions; each chunk is released
DELAY_MS after it was read. Killing the proxy (SIGKILL) drops whatever it holds,
which models a crash or partition of the replication link.
"""
import asyncio, os, sys, time

LISTEN, UPSTREAM, DELAY = sys.argv[1], sys.argv[2], float(sys.argv[3]) / 1000.0


async def pump(reader, writer):
    q: asyncio.Queue = asyncio.Queue()

    async def release():
        while True:
            t, data = await q.get()
            if data is None:
                writer.close()
                return
            wait = t + DELAY - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            writer.write(data)
            await writer.drain()

    task = asyncio.create_task(release())
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            q.put_nowait((time.monotonic(), data))
    finally:
        q.put_nowait((time.monotonic(), None))
        await task


async def handle(cr, cw):
    ur, uw = await asyncio.open_unix_connection(UPSTREAM)
    await asyncio.gather(pump(cr, uw), pump(ur, cw), return_exceptions=True)


async def main():
    if os.path.exists(LISTEN):
        os.unlink(LISTEN)
    server = await asyncio.start_unix_server(handle, path=LISTEN)
    async with server:
        await server.serve_forever()


asyncio.run(main())
