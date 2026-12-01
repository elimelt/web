---
title: Streaming Data
aliases:
  - performance-engineering/streaming
category: Performance Engineering
tags:
  - streaming
  - memory
  - bandwidth
  - throughput
  - performance
  - data-processing
date: 2024-12-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: A model of streaming data processing, covering memory bandwidth limits, memory budgets for Parquet, CSV and Arrow, pipeline and data parallelism, syscall overhead, zero-copy I/O and back-pressure in Java, Node.js and Python.
sources:
  - title: Apache Parquet documentation, configurations
    url: https://parquet.apache.org/docs/file-format/configurations/
    type: docs
  - title: Node.js stream documentation
    url: https://nodejs.org/api/stream.html
    type: docs
  - title: io_uring(7) man page
    url: https://man7.org/linux/man-pages/man7/io_uring.7.html
    type: docs
  - title: io_uring_prep_read(3) man page
    url: https://man7.org/linux/man-pages/man3/io_uring_prep_read.3.html
    type: docs
  - title: sendfile(2) man page
    url: https://man7.org/linux/man-pages/man2/sendfile.2.html
    type: docs
  - title: Markus Winand, "We need tool support for keyset pagination"
    url: https://use-the-index-luke.com/no-offset
    type: article
---

Stream processing consumes a dataset as an ordered sequence of chunks, each of which is processed and discarded before later chunks are read. Memory use is then bounded by the chunk size times the number of chunks in flight, independent of the size of the dataset. The technique applies when a dataset does not fit in memory, or when holding all of it would add latency without benefit. Uploading a large file to S3 is an example: reading the whole file into memory first delays the upload until the file is buffered, raising both latency and peak memory although the network is the bottleneck.

Libraries such as Node.js `stream` and the Java `Stream` APIs implement this mechanism. Their internal behavior matters when the streaming machinery is itself the bottleneck. The two metrics of interest are throughput (bytes per second) and peak memory footprint.

## A basic model of streaming

The bottleneck of a streaming workload lies in one of two places.

- Bottlenecked by processing: each byte of input requires expensive work, such as heavy per-record business logic. Optimization then targets that logic, since it far exceeds the time spent in the streaming machinery.
- Bottlenecked by I/O: the per-byte work is small, so the movement of data dominates and any overhead in the data path is significant.

Consider a dataset that is read from memory, passed through $n$ transformations and written back. If each transformation is a separate pass over the whole dataset, every pass reads its input and writes its output, so each input byte costs $2n$ bytes of DRAM traffic. Under an idealized model with memory bandwidth $B$, the effective rate is about $B / (2n)$. Fusing the transformations into one pass over cache-sized chunks keeps the intermediate results in cache, and the rate returns to the bound for a simple copy, $B / 2$ (one read plus one write). With $B = 20$ GB/s and $n = 3$, separate passes run at about 3.3 GB/s and the fused pass at about 10 GB/s. Measured rates fall below these bounds because of NUMA, contention and software overhead, and because on x86 a store to an uncached line first reads it (read for ownership) unless the code uses non-temporal stores.

CPUs move data in cache lines (typically 64 B), and the access pattern largely determines effective bandwidth, as measured in the [[systems/performance/streaming_benchmarks/cache_line_efficiency/README|Cache Line Efficiency Benchmark]]:

- `seq8`: Sequential scan that touches only 8 B per 64 B line. Prefetchers sustain the stream of lines, but effective bandwidth is about 1/8 of peak because most of each line is unused.
- `seq64`: Sequential scan consuming the whole 64 B line (e.g., via `memcpy`). Every byte fetched is used, so throughput approaches sustained memory bandwidth.
- `rand8`: Random pointer chasing with one dependent 8 B load per line. Each load waits for the previous one, so throughput is set by memory latency rather than bandwidth.

On the laptop used for that benchmark, `seq64` reached about 55 GB/s and `rand8` about 70 MB/s, a ratio near 800. The second figure is 8 B per dependent miss at roughly 115 ns per miss, which is DRAM latency.

## Streaming is like sequential pagination

Streaming is sequential pagination in which pages are processed in order and discarded immediately. Sequential access with no retention is what permits processing datasets larger than memory.

Traditional pagination permits pages to be requested in any order, e.g. `?page=10`. With offset pagination a database still reads and discards every row before the offset, even when an index supplies the sort order, so the cost of a page grows with its offset. Keyset (cursor) pagination resumes from the last key seen with an index seek and gives up random access to page numbers ([Winand](https://use-the-index-luke.com/no-offset)), which makes it the closest form of pagination to streaming.

In both cases memory falls from O(dataset size) to O(page size). Streaming needs no index at all, and reading a file in on-disk order attains `seq64`-style bandwidth.

## File formats

Each format defines its unit of reading differently. The memory required for streaming is that unit times the number processed concurrently, plus any buffers for decompression or parsing.

**Apache Parquet** splits a file into row groups. A row group holds one column chunk per column, and each column chunk is a sequence of pages that are compressed and decoded independently. A reader fetches the projected column chunks one row group at a time. Row-group size is a writer setting: parquet-java closes a row group at 128 MB (`parquet.block.size`), pyarrow at 1,048,576 rows, and the [format documentation](https://parquet.apache.org/docs/file-format/configurations/) recommends 512 MB to 1 GB for larger sequential I/O.

As a worked example, take 128 MB row groups on disk with a 3:1 compression ratio, and a query that reads 5 of 20 columns of similar size. Each row group contributes about $128 \times 5/20 = 32$ MB of compressed column chunks, which decode to about 96 MB of values, so about 128 MB of working memory per row group in flight.

**CSV** processes line by line. With 200-byte rows (an illustrative size) and an 8 KB read buffer, 40 rows are held in memory at once. Working memory is the buffer size plus parsing overhead, about 16 KB in total, whatever the file size.

**Apache Arrow** IPC files (Feather V2) store record batches in Arrow's in-memory columnar layout. An uncompressed file can be memory-mapped and read without copying or decoding: a column of 1 million 64-bit integers takes 8 MB on disk and 8 MB in memory, plus a 125 KB validity bitmap if it has nulls, and unselected columns are never read. pyarrow's `write_feather` compresses with LZ4 by default when available, and a compressed column is decompressed into a new buffer on read.

## Algorithms

Consider a pipeline that parses JSON, filters records, enriches them with external data, and aggregates results, with these per-record stage times:

- Parse: 50 μs
- Filter: 5 μs
- Enrich: 200 μs
- Aggregate: 20 μs

A single worker that runs each record through all four stages before starting the next spends 275 μs per record, for $1 \div 275\ \mu s \approx 3{,}600$ records/second.

**Pipeline parallelism** gives each stage its own worker. While enrich handles record $i$, parse handles record $i+1$, so the latency per record is still 275 μs but throughput rises to that of the slowest stage, $1 \div 200\ \mu s = 5{,}000$ records/second. Replicating only the bottleneck stage goes further: with four enrich workers that stage sustains 20,000 records/second, and parse at $1 \div 50\ \mu s = 20{,}000$ records/second becomes the limit.

**Data parallelism** runs the complete pipeline on different chunks. Eight workers reach $8 \times 3{,}600 \approx 29{,}000$ records/second with 8 times the working set, plus the cost of coordinating the aggregation, which then determines scalability. If workers synchronize on every update to a shared aggregate (e.g. a global sum), that update serializes the pipeline. Per-worker partial aggregates merged at the end avoid this. By [[systems/performance/amdahl-gustafson-scalability|Amdahl's law]], if 5% of the work is serial, the maximum speedup is $1 \div 0.05 = 20\times$ regardless of worker count.

**Windowing** introduces time-based memory requirements. A window that buffers raw records needs $W \times T \times R$, where $W$ is the window size in seconds, $T$ is the throughput in records/second, and $R$ is the record size in bytes. A 10-second window at 5,000 records/second buffers 50,000 records, 10 MB at 200 bytes each. An aggregate that can be updated incrementally, such as a count or sum, needs constant space per window and key instead.

## Linux I/O overhead

Every `read` system call switches to kernel mode, saving and later restoring user registers, runs kernel code, and copies data from the kernel to the user buffer. On modern x86-64 processors, a minimal system call (like `getpid`) takes from roughly 50 ns to a few hundred nanoseconds, depending on the CPU, the kernel version and the speculative-execution mitigations enabled. Reading 1000 4 KB blocks with traditional `read` and with [io_uring](https://man7.org/linux/man-pages/man7/io_uring.7.html) proceeds as follows.

**Traditional read():**

```c
for (int i = 0; i < 1000; i++) {
    read(fd, buffer, 4096);  // system call per read
}
// 1000 syscalls; overhead scales with call count
// Total data transfer: 4MB
```

**`io_uring`** (with [liburing](https://man7.org/linux/man-pages/man3/io_uring_prep_read.3.html)):

```c
// ring created with io_uring_queue_init(1024, &ring, 0)
for (int i = 0; i < 1000; i++) {
    struct io_uring_sqe *sqe = io_uring_get_sqe(&ring);
    io_uring_prep_read(sqe, fd, bufs[i], 4096, (__u64)i * 4096);  // memory writes only
}
io_uring_submit_and_wait(&ring, 1000);  // one system call submits all 1000
// completions are then read from the shared completion ring without system calls
// Total data transfer: 4MB
```

The difference grows with IOPS, since `io_uring` amortizes the per-call overhead. In exchange it adds complexity, because the application manages ring buffers, tracks completions and handles short reads. For sequential reading of large files, a larger buffer amortizes the same overhead with plain `read`: one 1 MB read replaces 256 reads of 4 KB.

**Memory mapping** (mmap) amortizes system call cost differently. One `mmap` call maps the entire file into virtual address space, and page faults bring data into memory on demand:

```c
void* data = mmap(NULL, file_size, PROT_READ, MAP_PRIVATE, fd, 0);
// No system call per read, just memory access
// But: a page fault on first access to each unmapped page
```

A minor fault, for a page already in the page cache, costs more than a minimal system call. The kernel's fault-around maps the neighbouring cached pages (64 KB by default) in the same fault, so a sequential scan over cached pages takes one fault per 16 pages rather than per page. After the fault the data is accessible at cache-line granularity, and for random access patterns mmap often performs well. For sequential streaming, `read` with large buffers is usually at least as fast; `madvise(MADV_SEQUENTIAL)` allows more aggressive read-ahead for a mapping.

## Zero-copy: following the data path

A standard file-to-socket transfer with `read` + `write` copies the data several times along this path:

1. **DMA from disk to kernel buffer**: performed by hardware, without CPU involvement
2. **CPU copy from kernel to user buffer**: `memcpy()` at memory bandwidth
3. **CPU copy from user to kernel socket buffer**: Another `memcpy()`
4. **DMA from kernel buffer to NIC**: performed by hardware

For a 1 GB file and sustained memory bandwidth $B_{mem}$, steps 2 and 3 take roughly $2 \times 1\,GB \div B_{mem}$.

With [sendfile](https://man7.org/linux/man-pages/man2/sendfile.2.html), those two copies are eliminated:

1. DMA from disk to kernel buffer
2. Direct DMA from kernel buffer to NIC (on NICs with scatter-gather DMA)

The CPU does not touch the data, so the transfer rate is limited by storage throughput, network throughput and kernel overhead rather than memory bandwidth.

```mermaid
flowchart LR
    subgraph RW[read plus write: two CPU copies]
        D1[Disk] -->|DMA| K1[Kernel buffer]
        K1 -->|CPU copy| U1[User buffer]
        U1 -->|CPU copy| S1[Socket buffer]
        S1 -->|DMA| N1[NIC]
    end
    subgraph SF[sendfile: zero CPU copies]
        D2[Disk] -->|DMA| K2[Kernel buffer]
        K2 -->|DMA| N2[NIC]
    end
    style U1 fill:#f9d0d0,stroke:#c00,color:#000
    style S1 fill:#f9d0d0,stroke:#c00,color:#000
    style K2 fill:#e8f5e9,color:#000
    style N2 fill:#e8f5e9,color:#000
```

## Implementations

The three implementations below share one structure: a bound on the number of chunks in flight, which makes peak memory about the chunk size times that bound.

### Java virtual threads

Java's virtual threads are user-mode threads multiplexed onto carrier threads. A virtual thread's stack lives on the heap and holds only its current frames, typically a few KB, while a platform thread reserves 1 MB by default on 64-bit Linux. They pay off when tasks block, for example on a network call; for a CPU-bound transform, a fixed pool with one thread per core does the same work.

```java
public class StreamProcessor {
    private static final int BUFFER_SIZE = 8192;
    private static final int MAX_CONCURRENT = 100;

    public void processLargeFile(Path inputPath, Path outputPath) throws Exception {
        try (var input = FileChannel.open(inputPath, StandardOpenOption.READ);
             var output = FileChannel.open(outputPath, StandardOpenOption.WRITE,
                 StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING)) {

            Semaphore backpressure = new Semaphore(MAX_CONCURRENT);
            ByteBuffer buffer = ByteBuffer.allocateDirect(BUFFER_SIZE);

            long position = 0;
            long fileSize = input.size();

            try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
                while (position < fileSize) {
                    backpressure.acquire();

                    buffer.clear();
                    int bytesRead = input.read(buffer, position);
                    if (bytesRead == -1) break;

                    buffer.flip();
                    byte[] data = new byte[bytesRead];
                    buffer.get(data);

                    long writePosition = position;
                    executor.submit(() -> {
                        try {
                            byte[] processed = transform(data);
                            ByteBuffer writeBuffer = ByteBuffer.wrap(processed);
                            output.write(writeBuffer, writePosition);
                        } catch (Exception e) {
                            // handle error
                        } finally {
                            backpressure.release();
                        }
                    });

                    position += bytesRead;
                }
            } // close() waits for all submitted tasks
        }
    }

    private byte[] transform(byte[] data) {
        // must preserve length: output is written at the input offset
        return data;
    }
}
```

The semaphore limits the chunks in flight to 100, so chunk copies occupy at most $100 \times 8$ KB = 800 KB. The direct ByteBuffer lets `FileChannel.read` fill native memory without the intermediate copy a heap buffer would need, but each chunk is then copied into a heap array so that the buffer can be reused for the next read.

### JavaScript stream back-pressure

[Node.js streams](https://nodejs.org/api/stream.html) control buffering with a high water mark per stream. A writable's `write()` returns `false` once its buffer reaches the high water mark; the writer should stop and resume on the `'drain'` event, which `pipeline` and `pipe` handle automatically.

```javascript
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import fs from 'node:fs';

async function processChunk(chunk) {
    // async processing
    return chunk;
}

const processor = new Transform({
    highWaterMark: 64 * 1024,
    transform(chunk, encoding, callback) {
        processChunk(chunk).then((out) => callback(null, out), callback);
    },
});

await pipeline(
    fs.createReadStream('large.file', { highWaterMark: 64 * 1024 }),
    processor,
    fs.createWriteStream('output.file'),
);
```

The read stream, both sides of the transform and the write stream each buffer up to about 64 KB, so the pipeline holds a few hundred KB regardless of file size. The high water mark is a threshold, not a hard limit. Node calls `transform` for one chunk at a time and waits for its callback before passing the next, so chunks within one Transform are processed serially. `pipeline` also propagates errors and destroys every stream on failure, which `pipe` does not.

### Python asyncio with bounded concurrency

Python's `asyncio` provides a bounded queue for the same pattern:

```python
import asyncio

CHUNK = 64 * 1024

async def transform(chunk: bytes) -> bytes:
    return chunk.upper()  # stand-in for async work, e.g. a network call

async def process_file(src: str, dst: str, max_in_flight: int = 20) -> None:
    # Each queue entry is the task for one chunk, in input order. The bounded
    # queue suspends the reader once max_in_flight chunks are pending.
    queue: asyncio.Queue = asyncio.Queue(maxsize=max_in_flight)

    async def reader():
        with open(src, 'rb') as f:
            while chunk := await asyncio.to_thread(f.read, CHUNK):
                await queue.put(asyncio.create_task(transform(chunk)))
        await queue.put(None)

    async def writer():
        with open(dst, 'wb') as f:
            while (task := await queue.get()) is not None:
                await asyncio.to_thread(f.write, await task)

    await asyncio.gather(reader(), writer())

asyncio.run(process_file('input.dat', 'output.dat'))
```

The writer awaits the transforms in input order, so output order matches input order. The queue, the chunk the reader is waiting to enqueue and the chunk being written bound the chunks in flight at 22, about 1.4 MB, and at most 22 transforms run at once. This concurrency helps only when `transform` awaits I/O; pure-Python CPU work gains nothing from threads under the GIL and belongs in a process pool.

## Related notes

- [[systems/performance/latency-throughput-and-utilization|latency, throughput, and utilization]]
- [[systems/performance/amdahl-gustafson-scalability|Amdahl, Gustafson, and Scalability Limits]]
- [[systems/operating-systems/benchmarks/bandwidth|Memory Bandwidth Benchmarks]]
- [[systems/databases/derived-data/ch10-batch-processing|Batch Processing Systems and MapReduce Fundamentals]]
- [[systems/performance/streaming_benchmarks/cache_line_efficiency/README|Cache Line Efficiency Benchmark]]
