#!/usr/bin/env python3
"""server.py PORT: accept TCP connections on 0.0.0.0:PORT, write the local address the client
reached (the endpoint IP after kube-proxy's DNAT), then echo bytes until the client closes."""
import asyncio, sys


async def handle(reader, writer):
    writer.write(writer.get_extra_info("sockname")[0].encode())
    await writer.drain()
    try:
        while data := await reader.read(64):
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    writer.close()


async def main():
    srv = await asyncio.start_server(handle, "0.0.0.0", int(sys.argv[1]), backlog=4096, reuse_address=True)
    async with srv:
        await srv.serve_forever()

asyncio.run(main())
