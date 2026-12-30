"""A stream that holds a bounded number of pieces (tested in test_pieces.py)."""

from asyncio import Queue, TaskGroup, to_thread

PIECE = 64 * 1024


async def stream(src, dst, work, waiting=20):
    queue = Queue(maxsize=waiting)

    async def reader(tasks):
        while piece := await to_thread(src.read, PIECE):
            # waits here while the queue is full
            await queue.put(tasks.create_task(work(piece)))
        await queue.put(None)

    async def writer():
        while task := await queue.get():
            await to_thread(dst.write, await task)

    async with TaskGroup() as tasks:
        tasks.create_task(reader(tasks))
        tasks.create_task(writer())
