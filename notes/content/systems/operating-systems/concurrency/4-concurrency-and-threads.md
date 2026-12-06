---
title: Concurrency and Threads
aliases:
  - operating-systems/v2-concurrency/4-concurrency-and-threads
  - systems/operating-systems/v2-concurrency/4-concurrency-and-threads
category: Operating Systems
tags:
  - concurrency
  - threads
  - operating systems
  - I/O devices
  - CPU utilization
  - parallel processing
  - context-switch
  - syscall
  - address-space
date: 2024-01-15
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Chapter 4 of OSPP on the thread abstraction and life cycle, thread control blocks, the implementation of kernel and user-level threads (including context switching and scheduler activations), and the alternatives of event-driven programming and data parallelism.
sources:
  - title: "Operating Systems: Principles and Practice (2nd ed.), Anderson and Dahlin, chapter 4"
    url: https://ospp.cs.washington.edu/
    type: textbook
  - title: "Scheduler Activations: Effective Kernel Support for the User-Level Management of Parallelism (Anderson, Bershad, Lazowska and Levy, TOCS 1992)"
    url: https://homes.cs.washington.edu/~tom/pubs/sched_act.pdf
    type: paper
---

Chapter 4 of [Operating Systems: Principles and Practice](https://ospp.cs.washington.edu/) treats the thread abstraction, its implementation by the operating system, and the conditions under which threads, event-driven programming or data parallelism is the appropriate structure for a concurrent program.

## Thread Use Cases

- **Program structure: expressing logically concurrent tasks.** Many applications are naturally concurrent, and threads express that concurrency directly in code.
- **Responsiveness: shifting work to run in the background.** Slow or blocking operations run on a background thread, so the main event loop remains responsive.
- **Performance: exploiting multiple processors.** Threads running on several processors complete more work in the same amount of time.
- **Performance: managing I/O devices.** If one thread blocks waiting for I/O, another thread can run on the CPU instead.

A hard disk access takes several milliseconds, enough time for a CPU to execute millions of instructions, and user input or network requests arrive with unpredictable latency. Both properties motivate overlapping I/O with computation. A media player, for example, might run one thread fetching high-quality video, another fetching audio, and a third fetching a low-quality stream for previews.

### Threads vs. Processes

Threads and processes combine in four configurations.

- **One thread per process.** The process is one sequence of instructions, run in user mode, that uses system calls to request privileged operations.
- **Many threads per process.** Several threads execute within the restricted rights of one process. Any of them can make a blocking system call without blocking its siblings.
- **Many single-threaded processes.** Each process resembles a thread, executing sometimes in the kernel and sometimes at user level. Different processes can be in system calls at the same time, in parallel on a multiprocessor.
- **Many kernel threads.** The kernel uses threads for its own work, running them in kernel mode.

## Thread Abstraction

A thread has two defining properties:

- **A single execution sequence.** Each thread executes its own stream of instructions.
- **Separately schedulable.** The kernel can run, suspend, and resume each thread independently.

### Running, Suspending, and Resuming Threads

Threads provide the illusion of an unlimited number of processors. A _thread scheduler_ picks which threads run, and the interleaving is transparent to the application.

#### Cooperative vs. preemptive multithreading

Early versions of the Macintosh OS used cooperative multithreading: the system switched threads only when the running thread voluntarily relinquished the processor. A thread that never yields keeps the CPU and starves every other thread. Modern operating systems use preemptive multithreading, where the kernel can preempt a thread at any point.

### Why "Unpredictable Speed"?

A correctness argument for concurrent code cannot rely on the relative speed of threads. Scheduling, cache state, interrupts, and load all make thread speed unpredictable, so a correct program has to work under every possible interleaving.

## POSIX Thread API

| Function Signature                                                                                          | Description                   |
| ----------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `pthread_create(pthread_t *thread, const pthread_attr_t *attr, void *(*start_routine) (void *), void *arg)` | Create a new thread.          |
| `pthread_join(pthread_t thread, void **retval)`                                                             | Wait for a thread to finish.  |
| `pthread_detach(pthread_t thread)`                                                                          | Detach a thread.              |
| `pthread_self()`                                                                                            | Get the current thread.       |
| `pthread_exit(void *retval)`                                                                                | Terminate the current thread. |
| `pthread_cancel(pthread_t thread)`                                                                          | Request cancellation.         |

Threads enable **asynchronous procedure calls**, where the called function runs in the background. The textbook uses a simplified `thread.h` API for its examples (the real `pthread_create` takes the four arguments in the table above):

```c
 #include <stdio.h>
 #include "thread.h"
 static void go(int n);
 #define NTHREADS 10
 static thread_t threads[NTHREADS];

 int main(int argc, char **argv) {
    int i;
    long exitValue;
    for (i = 0; i < NTHREADS; i++){
       thread_create(&(threads[i]), &go, i);
    }

    for (i = 0; i < NTHREADS; i++){
        exitValue = thread_join(threads[i]);
        printf("Thread %d returned with %ld\n",
        i, exitValue);
    }

    printf("Main thread done.\n");
    return 0;
 }

 void go(int n) {
    printf("Hello from thread %d\n", n);
    thread_exit(100 + n);
    // Not reached
 }
```

### Fork-Join Parallelism

A simple example zeroes a block of memory using multiple threads. Operating systems zero memory frequently, for instance after a process exits so its data does not leak to the next process. The textbook's estimates indicate that parallelization is worthwhile: zeroing 1 GB of memory takes about 50 ms, while creating a thread costs on the order of 10 microseconds, so the cost of creating 10 threads is negligible next to the work they split.

```c
 // To pass two arguments, we need a struct to hold them.
 typedef struct params {
    unsigned char *buffer;
    int length;
 };

 #define NTHREADS 10
 void go (struct params *p) {
    memset(p->buffer, 0, p->length);
 }
 // Zero a block of memory using multiple threads.
 void blockzero (unsigned char *p, int length) {
    int i;
    thread_t threads[NTHREADS];
    struct params params[NTHREADS];

    // For simplicity, assumes length is divisible by NTHREADS.
    assert((length % NTHREADS) == 0);

    for (i = 0; i < NTHREADS; i++) {
        params[i].buffer = p + i * length/NTHREADS;
        params[i].length = length/NTHREADS;
        thread_create_p(&(threads[i]), &go, &params[i]);
    }

    for (i = 0; i < NTHREADS; i++)
        thread_join(threads[i]);
 }
```

Memory can also be zeroed lazily by a background thread that runs while another process executes. When the memory is needed again, the kernel joins on the background thread.

## Thread Data Structures and Life Cycle

The state of a multithreaded program divides into shared state and per-thread state. Per-thread state consists of the thread's stack, registers, and metadata, tracked in a **thread control block (TCB)** per thread.

### Thread Control Block

For every thread it creates, the OS allocates a TCB holding both the state of the computation and the metadata needed to manage the thread.

#### Per-thread Computation State

Each thread needs a pointer to the top of its own stack, which works the same as a single-threaded program's stack: one frame per function call, holding local variables, parameters, and the return address. **When a new thread is created, the OS allocates it a new stack.**

The TCB also holds the saved processor registers while the thread is not running. Some systems store them on the thread's stack, with the TCB holding only the stack pointer, while others reserve space in the TCB.

#### How big of a stack?

Kernel stacks cannot be paged out, so they are kept small (a few pages; 16 KB on x86-64 Linux). By convention, kernel code keeps procedure call nesting shallow and allocates large data structures on the heap. A large structure declared as a local variable in kernel code can overflow the kernel stack.

User-level stacks reside in virtual memory and are less constrained, but each thread's stack is still a fixed-size region, so deep recursion or large local arrays can overflow it (Go is an exception: its runtime grows goroutine stacks by copying them). POSIX lets a program set the stack size. To detect overflow, pthread implementations place an inaccessible guard page, one page by default, at the end of each stack, so an overflow into it raises `SIGSEGV` ([`pthread_attr_setguardsize(3)`](https://man7.org/linux/man-pages/man3/pthread_attr_setguardsize.3.html)). A frame larger than the guard page can skip past it.

#### Per-thread Metadata

Per-thread metadata includes the thread id, scheduling priority and status. It also includes thread-local variables, which span function calls like globals do while staying private to each thread. `errno` is the classic example: a macro that expands to a thread-local variable holding the error code of the most recent failed system call or library function in that thread. Heap allocators also use thread-local state, subdividing the heap into per-thread regions so parallel allocation avoids contention.

### Shared State

Shared state consists of program code, statically allocated global variables, and dynamically allocated heap variables. Nothing protects one thread's stack from another thread of the same process, so the programmer must know which variables are meant to be shared (globals, heap objects) and which are meant to be private (locals).

## Thread Life Cycle

| State    | Location of TCB                         | Location of registers |
| -------- | --------------------------------------- | --------------------- |
| INIT     | Being created                           | TCB                   |
| READY    | Ready list                              | TCB                   |
| RUNNING  | Running list                            | CPU                   |
| WAITING  | Synchronization variable's waiting list | TCB                   |
| FINISHED | Finished list then deleted              | TCB or deleted        |

```mermaid
stateDiagram-v2
    [*] --> INIT: thread_create
    INIT --> READY: TCB on the ready list
    READY --> RUNNING: scheduler loads registers from TCB
    RUNNING --> READY: preempted or thread_yield
    RUNNING --> WAITING: I/O, thread_join, lock
    WAITING --> READY: awaited event occurs
    RUNNING --> FINISHED: thread_exit
    FINISHED --> [*]: TCB freed after exit status is read
```

### INIT

- The thread's per-thread data structures are being allocated and initialized.
- When they are ready, the thread moves to READY and joins the _ready list_, a queue or priority queue.

### READY

- The thread could run, and its TCB sits on the ready list holding its saved registers.
- The scheduler can load those registers onto a processor at any time, moving the thread to RUNNING.

### RUNNING

- The thread is executing, so its registers live in the processor rather than the TCB.
- The scheduler can preempt it back to READY, or the thread can yield with `thread_yield`.
- Some systems do not separate the two states. Linux marks both ready and running tasks `TASK_RUNNING` and records separately which task each CPU is currently executing.

### WAITING

- The thread is waiting for an event (I/O completion, a `thread_join`, a lock), and its TCB sits on that synchronization variable's waiting list. When the event occurs, it moves back to READY.

### FINISHED

- The thread will never run again. Most resources are freed, but the TCB stays on the _finished list_ so another thread can still retrieve the exit status through `thread_join`. After that, the TCB can be fully freed.

#### The idle thread

A system with $k$ processors keeps exactly $k$ threads in the RUNNING state. When a processor has nothing to run, it runs the idle thread, a loop that executes an instruction such as x86 `hlt` to put the processor in a low-power state until the next interrupt. Halting also helps under virtualization: a virtual CPU that halts traps to the hypervisor, which can give the physical processor to a different VM.

#### Where is the TCB stored?

On a multiprocessor, each processor runs a different thread, so the current TCB must be located per processor. x86 has hardware support for fetching the ID of the current processor, so the TCB pointer can live in a global array indexed by processor. Without hardware support, the kernel can use the fact that the stack pointer is unique per thread: allocate each kernel stack at an address aligned to its size, store a pointer to the TCB at the lowest address of the stack (below the procedure frames, since the stack grows down), and find it by masking off the low bits of the stack pointer.

## Implementing Kernel Threads

```c
 // func is a pointer to a procedure the thread will run.
 // arg is the argument to be passed to that procedure.
 void thread_create(thread_t *thread, void (*func)(int), int arg) {
   // Allocate TCB and stack
   TCB *tcb = new TCB();
   thread->tcb = tcb;
   tcb->stack_size = INITIAL_STACK_SIZE;
   tcb->stack = new Stack(INITIAL_STACK_SIZE);
   // Initialize registers so that when thread is resumed, it will start running at
   // stub. The stack starts at the top of the allocated region and grows down.
   tcb->sp = tcb->stack + INITIAL_STACK_SIZE;
   tcb->pc = stub;
   // Create a stack frame by pushing stub's arguments and start address
   // onto the stack: func, arg
   *(tcb->sp) = arg;
   tcb->sp--;
   *(tcb->sp) = func;
   tcb->sp--;
   // Create another stack frame so that thread_switch works correctly.
   // This routine is explained later in the chapter.
   thread_dummySwitchFrame(tcb);
   tcb->state = READY;
   readyList.add(tcb); // Put tcb on ready list
 }

 void stub(void (*func)(int), int arg) {
   (*func)(arg); // Execute the function func()
   thread_exit(0); // If func() does not call exit, call it here.
 }
```

Creating a thread allocates its TCB and stack, sets up the saved registers so that the thread begins executing in `stub` when first switched to (`stub` calls `func`, then `thread_exit`), and puts the TCB on the ready list.

### Deleting a thread

A thread that calls `thread_exit` cannot free its own stack and TCB, since it is still running on that stack, and if it were preempted mid-cleanup it would never be scheduled again to finish. The exiting thread therefore sets its state to FINISHED and puts itself on the finished list for some _other_ thread to clean up.

### Thread Context Switch

To move a thread from RUNNING to READY, the OS saves its register values into its TCB, then loads the next thread's register values from that thread's TCB.

Interrupts must be disabled during the switch. In `thread_yield` below, suppose a timer interrupt arrives after `getNextThread` has removed `chosenTCB` from the ready list but before `thread_switch` runs. The handler switches to some other thread from the ready list, and `chosenTCB` is then on no list and not running, so it cannot be scheduled until the interrupted thread happens to run again.

```c
// We enter as oldThread, but we return as newThread.
 // Returns with newThread's registers and stack.
 void thread_switch(oldThreadTCB, newThreadTCB) {
   pushad; // Push general register values onto the old stack.
   oldThreadTCB->sp = %esp; // Save the old thread's stack pointer.
   %esp = newThreadTCB->sp; // Switch to the new stack.
   popad; // Pop register values from the new stack.
   return;
 }
 void thread_yield() {
   TCB *chosenTCB, *finishedTCB;
   // Prevent an interrupt from stopping us in the middle of a switch.
   disableInterrupts();
   // Choose another TCB from the ready list.
   chosenTCB = readyList.getNextThread();
   if (chosenTCB == NULL) {
      // Nothing else to run, so go back to running the original thread.
   } else {
      // Move running thread onto the ready list.
      runningThread->state = ready;
      readyList.add(runningThread);
      thread_switch(runningThread, chosenTCB); // Switch to the new thread.
      runningThread->state = running;
   }
   // Delete any threads on the finished list.
   while ((finishedTCB = finishedList->getNextThread()) != NULL) {
      delete finishedTCB->stack;
      delete finishedTCB;
   }
   enableInterrupts();
 }
 // thread_create must put a dummy frame at the top of its stack:
 // the return PC and space for pushad to have stored a copy of the registers.
 // This way, when someone switches to a newly created thread,
 // the last two lines of thread_switch work correctly.
 void thread_dummySwitchFrame(TCB *tcb) {
   *(tcb->sp) = stub; // Return to the beginning of stub.
   tcb->sp--;
   tcb->sp -= SizeOfPopad;
 }
```

#### Separating mechanism from policy

This principle separates the mechanism that performs an action from the policy that decides when to perform it. `thread_switch` is a mechanism for switching threads; the policy for when to switch lives in the scheduler. Virtual memory splits the same way: the MMU is the mechanism for translating addresses, while the page replacement algorithm is the policy for what stays in memory.

Context switches are of two kinds:

- **Voluntary switch**: the thread calls a library function that triggers the switch (`thread_yield`, and similarly `thread_exit` and `thread_join`).
- **Involuntary switch**: an interrupt or exception preempts the thread. The interrupt hardware saves part of the current thread's state, the handler saves the rest, and the handler may then switch to another thread (on a timer interrupt, or when I/O such as keyboard input wakes a waiting thread).

## Combining Kernel Threads and Single-Threaded User Processes

A single-threaded user process behaves like a kernel thread that sometimes runs at user level: the kernel keeps a process control block and a kernel interrupt stack for it and switches to and from it with the same mechanism.

### Switching between kernel threads and kernel handlers

On x86 the processor chooses the stack from the current privilege level (the low bits of the CS register).

- **Entering the handler**: if already in kernel mode, the processor pushes EFLAGS, CS and the instruction pointer onto the current stack. From user mode, it first switches to the kernel interrupt stack and pushes the user stack pointer, then those three registers.
- **Returning from the handler**: `iret` pops the instruction pointer, CS and EFLAGS, and also pops the user stack pointer when the saved CS is at user privilege.

## Implementing Multi-threaded Processes

### Multithreaded Processes with Kernel Threads

A thread in a process has a user-level stack, a kernel interrupt stack, and a kernel TCB. To create a thread, the process calls a library function that allocates a user-level stack, then makes a system call to create the kernel thread and return a thread id. The kernel allocates the TCB and kernel stack and puts the thread on the ready list. `join`, `exit`, and `yield` are likewise system calls that manipulate TCBs and the ready list.

### User-Level Threads without Kernel Threads

Threading can be added to an OS with no kernel support at all. Early versions of the JVM did this with _green threads_. The process implements the kernel's data structures and scheduling policies in user space, so threading operations become plain procedure calls instead of system calls.

The kernel sees one thread per process, so the user-level threads cannot run on multiple processors, and when any of them makes a blocking system call, every thread in the process blocks.

### Preemptive User-Level Threads

Preemption at user level is implemented with **signals**. To preempt within process **P**:

1. The user-level thread library makes a system call to register a timer signal handler and signal stack with the kernel.
2. When a hardware timer interrupt occurs, the hardware saves P's register state and runs the kernel's handler.
3. Instead of restoring P's register state and resuming P where it was interrupted, the kernel's handler copies P's saved registers onto P's signal stack.
4. The kernel resumes execution in P at the registered signal handler on the signal stack.
5. The signal handler copies the processor state of the preempted user-level thread from the signal stack to that thread's TCB.
6. The signal handler chooses the next thread to run, re-enables the signal handler (the equivalent of re-enabling interrupts), and restores the new thread's state from its TCB into the processor.

### User-Level Threads with Kernel Support

A thread library can multiplex $N$ user-level threads onto $M$ kernel threads, typically one per processor. The kernel schedules the kernel threads, and the user-level scheduler running in each kernel thread picks user-level threads to run on it. The kernel still has no view of the user-level threads, so when one blocks on I/O, its kernel thread blocks and the process loses that processor until the I/O completes.

```mermaid
flowchart TD
    subgraph P[Process, N user-level threads]
        U1[User thread 1]
        U2[User thread 2]
        U3[User thread 3]
        U4[User thread 4]
        S1[User-level scheduler A]
        S2[User-level scheduler B]
        U1 --> S1
        U2 --> S1
        U3 --> S2
        U4 --> S2
    end
    subgraph K[Kernel, M kernel threads]
        KT1[Kernel thread 1]
        KT2[Kernel thread 2]
    end
    S1 --> KT1
    S2 --> KT2
    KT1 --> C1[Processor 1]
    KT2 --> C2[Processor 2]
    style KT1 fill:#e3f2fd
    style KT2 fill:#e3f2fd
```

#### Scheduler Activations

[Scheduler activations](https://homes.cs.washington.edu/~tom/pubs/sched_act.pdf) (Anderson et al., 1992) let the user-level and kernel schedulers coordinate. The kernel decides how many processors the process gets and remains unaware of individual user-level threads; thread operations that need no kernel involvement stay at user level.

- The user-level scheduler makes system calls to ask for more processors and to report that a processor is idle.
- The kernel upcalls the user-level scheduler to notify it of events:
  - A processor has been added to the process.
  - A processor has been preempted.
  - A scheduler activation has blocked (for example, on I/O).
  - A blocked scheduler activation has unblocked.

A **scheduler activation** replaces the kernel thread as the execution context, with its own stack and CPU context. The kernel never resumes a stopped activation directly: it upcalls into the user-level scheduler in a new activation, passing the stopped thread's saved state, and that scheduler decides which user-level thread runs next.

## Alternatives to Threads

### Asynchronous I/O and Event-Driven Programming

With asynchronous I/O, the process issues an I/O request via system call, the call returns immediately, and the process keeps running. When the I/O completes, the kernel notifies the process by one of:

- calling a signal handler (callback)
- placing the result in a queue in the process's address space
- placing the result in a queue in the kernel's address space, which the process polls through a system call

A single thread can interleave many I/O-bound tasks by waiting on multiple events at once. A web server with 10 active clients issues one `select` call over all 10 connections, and when it returns, reads from whichever client has data ready, without blocking.

#### Event-Driven Programming

The pattern extends to requests that involve a sequence of I/O operations. Handling a web request means accepting a connection, then reading the request, then processing it, then reading the requested data from disk or a database, then writing the response. **Event-driven programming** tracks each in-flight task with a **continuation**, a data structure recording the task's current state and next step.

#### Event-Driven Programming vs. Threads

In either model the program blocks until a task can proceed, restores that task's state, executes its next step, and blocks again. The difference is where the state lives: in a continuation managed by the program, or in a thread managed by the OS.

A web server that reads from multiple clients and stores the data in a table of buffers can be written in either style:

```c
 // Event-driven
 Hashtable<Buffer*> *hash;

 while(1) {
   connection = use select() to find a
                  readable connection ID
   buffer = hash.remove(connection);
   got = read(connection, tmpBuf, TMP_SIZE);
   buffer->append(tmpBuf, got);
   buffer = hash.put(connection, buffer);
 }

 // Thread-per-client
 Buffer *buffer;
 while(1) {
   got = read(connection, tmpBuf, TMP_SIZE);
   buffer->append(tmpBuf, got);
 }
```

##### Performance

The performance argument for event-driven programming rests on two points.

1. **No context switch overhead.** Context switches take time, occur unpredictably, and displace cache contents. A switch between processes can also flush the TLB, though threads of one process share an address space and a switch between them does not.
2. **No memory overhead.** Thread stacks take space. On modern systems this matters less than it used to: 1000 threads with 8 KB stacks on a 1 GB machine is under 1% of memory.

Conversely, a purely event-driven program cannot use multiple processors, so in practice events are combined with threads: a process runs $N$ threads, each multiplexing tasks with an event-driven model. Event-driven code is also harder to reason about, and for substantial background work, threads often give simpler code.

### Data Parallel Programming

SIMD instructions perform the same operation on multiple pieces of data at once. The x86 SSE instruction `addps` adds 4 pairs of single-precision floats at once, which matches the structure of image processing, where the same operation applies to every pixel. In data parallel programming the programmer specifies the operation on one piece of data and the hardware applies it across many.

SQL databases, video codecs and GPUs all exploit data parallelism. At datacenter scale, MapReduce splits a large dataset into pieces, applies a function to each piece in parallel, and combines the results.

## Related notes

- [[systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects|synchronization]]
- [[systems/scheduling/1-single-resource/uniprocessor-scheduling|uniprocessor scheduling]]
- [[systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling|multiprocessor scheduling]]
