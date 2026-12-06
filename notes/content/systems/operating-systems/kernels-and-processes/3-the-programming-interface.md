---
title: Syscall API Reference
aliases:
  - operating-systems/v1-kernels-and-processes/3-the-programming-interface
  - systems/operating-systems/v1-kernels-and-processes/3-the-programming-interface
category: Operating Systems
tags:
  - operating systems
  - syscall
  - process management
  - i/o operations
date: 2024-01-10
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Chapter 3 of OSPP on the UNIX system call interface for process management and I/O, a comparison of fork, exec and wait with Windows CreateProcess, pipes and dup2 for inter-process communication, and the placement of operating system functionality in monolithic kernels and microkernels.
sources:
  - title: "Operating Systems: Principles and Practice (2nd ed.), Anderson and Dahlin, chapter 3"
    url: https://ospp.cs.washington.edu/
    type: textbook
---

Chapter 3 of [Operating Systems: Principles and Practice](https://ospp.cs.washington.edu/) treats the system call interface an operating system exposes to applications, mainly process management and I/O in UNIX, and why the interface has the form it does.

## System calls covered

The chapter uses simplified signatures. Where the POSIX call differs, the table says so.

### Creating and managing processes

| Function                  | Description                                                                                                     |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `fork()`                  | Create a child process as a clone of the current process; `fork` returns in both.                               |
| `exec(prog, args)`        | Run the application `prog` in the current process. POSIX provides the `execve` family.                          |
| `exit()`                  | Tell the kernel the current process is complete, so its data structures can be reclaimed.                       |
| `wait(processID)`         | Pause until the child process has exited. POSIX: `waitpid`.                                                     |
| `signal(processID, type)` | Send an asynchronous notification of a given type to a process. POSIX: `kill(pid, sig)`.                        |

### I/O operations

| Function                                 | Description                                                                                                                                   |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `fileDesc open(name)`                    | Open the file, channel, or device `name`; return a file descriptor for the other calls.                                                       |
| `pipe(fileDesc[2])`                      | Create a one-directional pipe; return a descriptor for reading and one for writing.                                                         |
| `dup2(fromFileDesc, toFileDesc)`         | Make `toFileDesc` a copy of `fromFileDesc`, e.g. to replace a child's `stdin` or `stdout` before `exec`.                                      |
| `int read(fileDesc, buffer, size)`       | Read up to `size` bytes into `buffer`. Returns the number of bytes actually read.                                                             |
| `int write(fileDesc, buffer, size)`      | Copy up to `size` bytes into the kernel output buffer; blocks only if the buffer is full.                                                     |
| `fileDesc select(fileDesc[], arraySize)` | Return a descriptor from the array that has data to read. POSIX `select` instead returns a count and marks the ready descriptors in place.     |
| `close(fileDescriptor)`                  | Tell the kernel the process is done with this file, channel, or device.                                                                       |

## Overview

An operating system provides applications with process management, input/output, thread management, memory management, a file system, networking, graphics and window management, and authentication and security. Chapter 3 treats the first two.

### Design choices

A given piece of functionality can be placed in any of several components:

| Component                                   | Example                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------ |
| User-level program                          | Login and process management programs in both UNIX and Windows.          |
| User-level library                          | User interface widgets in macOS and Windows.                             |
| Kernel, accessed via system calls           | File system and network stack in UNIX and Windows.                       |
| Standalone server process invoked by kernel | Window manager in macOS (WindowServer).                                  |

UNIX implements as much as possible in user-level programs and keeps the system call interface small, a "thin waist" analogous to IP in the network stack, so a program written against it ports to most UNIX systems.

Three considerations constrain where functionality can be placed.

- **Safety**: resource management and protection belong to the OS. In a user-level program or library they could be bypassed.
- **Reliability**: kernel code is not protected from other kernel code, so a smaller kernel has fewer bugs that can crash the system. The limiting case is the **microkernel**, which provides little beyond inter-process communication and runs everything else in user-level servers.
- **Performance**: crossing between user level and the kernel is expensive, so the design should minimize crossings. Windows NT originally ran its window manager and graphics code in a user-level server process (`csrss`); NT 4.0 moved them into the kernel (`win32k.sys`) to improve graphics performance.

## Process Management

### Windows process management

Windows creates a process with a single system call, `CreateProcess`. It creates a process control block (PCB) and a new address space, loads the program, copies in its arguments, and tells the scheduler the process is ready to run. Because the parent often sets parts of the child's execution environment, the call takes ten parameters:

```c
 if (!CreateProcess(NULL, // No module name (use command line)
     argv[1], // Command line
     NULL, // Process handle not inheritable
     NULL, // Thread handle not inheritable
     FALSE, // Set handle inheritance to FALSE
     0, // No creation flags
     NULL, // Use parent's environment block
     NULL, // Use parent's starting directory
     &si, // Pointer to STARTUPINFO structure
     &pi ) // Pointer to PROCESS_INFORMATION structure
 )
```

### UNIX process management

UNIX splits process creation into two system calls:

```c
pid_t fork(void);
int exec(char* prog, char* args);
```

`fork` creates a PCB and a new address space for the child, copies the parent's address space and open files into it, and makes it runnable. The child differs from the parent only in its pid and in the return value of `fork`: the child sees 0, the parent sees the child's pid. Modern kernels copy the address space lazily: both processes share pages marked copy-on-write, and a page is duplicated only when one of them writes to it.

`exec` loads `prog` into the current address space, copies in `args`, and starts execution at the program's entry point. It does not create a new process, and it returns only if it fails.

Between the two calls the child sets up its own environment, such as redirecting its open files, so no parameters are needed to describe it. This is what makes shell redirection and pipelines simple.

`fork` is also useful without `exec`. Chrome runs web pages in separate renderer processes, so a crashed or malicious page affects only its own process. On Linux, Chrome forks each renderer from a [zygote](https://chromium.googlesource.com/chromium/src/+/main/docs/linux/zygote.md) process that has already loaded and initialized Chrome's shared libraries, so a new renderer skips that setup.

### exit, wait and kernel handles

`wait(pid)` blocks until the child exits and returns its exit status, or returns immediately if the child has already exited. The Windows equivalent, `WaitForSingleObject`, names what is awaited more explicitly.

A UNIX process terminates by calling `exit`, which releases its address space and open files. The kernel keeps the PCB, with the exit status, for the parent to collect; until then the child is a **zombie**. The PCB is reclaimed when the parent calls `wait`, or, if the parent exits first, by `init`, which adopts orphans and waits for them ([wait(2)](https://man7.org/linux/man-pages/man2/wait.2.html)). Calling `wait` is optional, but a long-running parent that never calls it accumulates zombies.

More generally, system calls in both systems return handles to kernel objects, such as a pid or a file descriptor. A handle is an integer rather than a kernel pointer, and the kernel validates it on every use. The kernel keeps a reference count per object and frees the object when the count reaches zero ([[systems/operating-systems/kernels-and-processes/handle-tables|Handle Tables]]).

### Signals

The chapter's `signal(pid, type)` sends a notification; in POSIX that call is `kill`. The receiving process registers a handler for each signal type with `signal`:

```c
typedef void (*sig_t) (int);
sig_t signal(int sig, sig_t func);
```

Typing `ctrl-c` sends `SIGINT` to the foreground program, which by default terminates it. `signal` returns the previous handler; its semantics differ across UNIX variants, so portable code uses `sigaction`:

```c
int sigaction(int sig,
              const struct sigaction *restrict act,
              struct sigaction *restrict oact);
```

## Input/Output

The UNIX I/O interface rests on six design decisions.

- **Uniformity**: all devices use the same calls, `open`, `close`, `read` and `write` (plus `lseek` and `ioctl`), so a new device needs no change to the interface.
- **Open before use**: a process opens a device and then uses the returned **file descriptor**. Opening lets the OS check permissions and track which processes use which devices. Processes start with stdin (0), stdout (1) and stderr (2) open.
- **Byte-oriented**: every device is a stream of bytes, even one that stores fixed-size blocks. This makes pipes simple to implement.
- **Kernel-buffered reads**: streamed sources and block devices look the same, and the kernel can read ahead, fetching more than was asked for to serve later reads from memory.
- **Kernel-buffered writes**: `write` returns once the data is in a kernel buffer, and the transfer to the device happens later. If the buffer is full, `write` blocks.
- **Explicit close**: `close` releases the descriptor. When the last descriptor referring to an open file is closed, the kernel frees its resources. `close` does not force buffered data to disk; `fsync` does ([close(2)](https://man7.org/linux/man-pages/man2/close.2.html)).

## Inter-Process Communication

A **UNIX pipe** is a kernel buffer with a read descriptor and a write descriptor. Data comes out in the order it went in, and the buffer decouples producer from consumer. The kernel frees the pipe when all descriptors for both ends are closed. A TCP connection behaves like a pair of pipes between machines, one in each direction.

A server with pipes open to several clients must read from whichever client has data ready. `select` blocks until one of a set of descriptors is ready:

```c
int select(int nfds, fd_set *readfds, fd_set *writefds,
           fd_set *exceptfds, struct timeval *timeout);
```

`poll` does the same with an array of descriptors, so it has no limit on descriptor numbers; `select` handles only descriptors below `FD_SETSIZE` (1024 in glibc):

```c
int poll(struct pollfd *fds, nfds_t nfds, int timeout);
```

## Case Study: The UNIX Shell

The core of a shell is a fork/exec/wait loop:

```c
//                    [!!!] pseudocode [!!!]
main() {
    char *prog = NULL;
    char **args = NULL;
    // Read the input a line at a time, and parse each line into the program
    // name and its arguments. End loop if we've reached the end of the input.
    while (readAndParseCmdLine(&prog, &args)) {
        // Create a child process to run the command.
        int child_pid = fork();
        if (child_pid == 0) {
            // I'm the child process.
            // Run program with the parent's input and output.
            exec(prog, args);
            // Reached only if exec fails.
            exit(1);
        } else {
            // I'm the parent; wait for the child to complete,
            // then read the next command.
            wait(child_pid);
        }
    }
    return 0;
}
```

One iteration of the loop, including the interval in which the child can rewire its descriptors:

```mermaid
sequenceDiagram
    participant Shell
    participant Kernel
    participant Child

    Shell->>Kernel: fork()
    Kernel-->>Shell: returns child pid
    Kernel-->>Child: returns 0
    Note over Child: rewires stdin/stdout with dup2 if redirecting
    Child->>Kernel: exec(prog, args)
    Note over Child: same process, new program
    Shell->>Kernel: wait(pid), blocks
    Child->>Kernel: exit()
    Kernel-->>Shell: wait returns exit status
```

Programs read and write file descriptors without knowing what is behind them, which gives the shell three capabilities.

- **A file of commands is a program**: the shell can read commands from a file and run them as if typed. A script names its interpreter on its first line with a shebang, such as `#!/bin/sh`, which `exec` recognizes.
- **Input/output to files**: `<` and `>` redirect stdin and stdout. The shell implements them with `open` and `dup2` in the child before `exec`.
- **Input/output to other programs**: `|` connects programs. The shell creates a `pipe` and, in each child, uses `dup2` to attach one end to stdout or stdin. The programs in a pipeline run concurrently, each in its own process.

## Case Study: Inter-Process Communication

### Producer/consumer

```txt

    Producer                            Consumer
    --------                            --------
       |                                   | ^
       | write                        read | |
       |                                   | |
       |                                   v |
       |
       |                                    ^
  _____|____________________________________|_________________
KERNEL |                                    |
       |                                    |
       |       _____________                |
       +-------|||||||||||||----------------+
               _____________
             Pipe/Kernel Buffer
```

The producer and consumer do not coordinate directly. When the buffer is full, the producer's writes block; when it is empty, the consumer's reads block. On Linux the default pipe capacity is 65,536 bytes, so a producer can run up to 64 KiB ahead of its consumer ([pipe(7)](https://man7.org/linux/man-pages/man7/pipe.7.html)).

When the producer is done, it closes its end. The consumer reads what remains, then `read` returns 0 (end of file), the consumer closes its end, and the kernel frees the buffer. In the other direction, a write to a pipe whose read ends are all closed raises `SIGPIPE` in the writer.

### Client/server

```txt
         Client                              Server
       ----------                          ----------
       |      ^ |                             |     ^ |
     write    | |                             |     | |
       |      | |                       write |     | |
       |      | v read                        |     | v read
User   |       ^                              |      ^
_______|_______|______________________________|______|__________
Kernel |       |                              |      |
       |       |                              |      |
       |       |       _______________        |      |
       |       +-------||||||||||||||| <------+      |
       |               ---------------               |
       |                                             |
       |               _______________               |
       +-------------->|||||||||||||||---------------+
                       ---------------
                       Pipe/Kernel Buffer
```

Client/server uses two pipes, one per direction. The client writes a request into one and reads the response from the other; the server reads, validates and handles the request, and writes the response.

```c
//                   [!!!] pseudocode [!!!]

Client:
    char request[RequestSize];
    char reply[ReplySize];

    // ..compute..

    // Put the request into the buffer.
    // Send the buffer to the server.
    write(output, request, RequestSize);

    // Wait for response.
    read(input, reply, ReplySize);

    // ..compute..

Server:
    char request[RequestSize];
    char reply[ReplySize];

    // Loop waiting for requests.
    while (1) {
        // Read incoming command.
        read(input, request, RequestSize);

        // Do operation.

        // Send result.
        write(output, reply, ReplySize);
    }
```

Each side issues a write followed by a read, so the pair could be one system call, saving a kernel crossing at the cost of a wider interface. Because the client always waits for the server, the kernel can also run the server on the client's processor immediately, as microkernel Windows did in the early 1990s. On a multicore system the kernel can instead give client and server a shared memory region, through which they communicate without entering the kernel.

A server that accepts requests from many clients (a print queue, for example) uses `select`:

```c
Server:
    char request[RequestSize];
    char reply[ReplySize];
    FileDescriptor clientInput[NumClients];
    FileDescriptor clientOutput[NumClients];
    // Loop waiting for a request from any client.
    while (fd = select(clientInput, NumClients)) {
        // Read incoming command from a specific client.
        read(clientInput[fd], request, RequestSize);
        // Do operation.
        // Send result.
        write(clientOutput[fd], reply, ReplySize);
    }
```

## Operating System Structures

Kernel subsystems depend on one another extensively. Most of them use the kernel's synchronization primitives; virtual memory depends on processor-specific address translation hardware; the file system and virtual memory share a pool of physical memory and both depend on the disk driver; and the file system can depend on the network stack when the disk is on another machine. Coupling subsystems tightly improves performance and makes the kernel harder to maintain.

### Monolithic kernels

Monolithic kernels keep most functionality inside the kernel, with modules that call each other freely. Two structuring patterns recur.

#### Hardware abstraction layer

A hardware abstraction layer (HAL) puts processor-specific operations (context switches, interrupts, exceptions, traps) and machine configuration behind platform-independent procedures. Porting the OS to a new processor family then means implementing the HAL for it. In Windows, the kernel is linked at boot with routines for the specific hardware configuration, and Microsoft ships a separate kernel binary per processor architecture.

#### Dynamically loaded device drivers

**Dynamically loadable device drivers** are added to a running kernel. Manufacturers write drivers against a standard OS interface, and the kernel calls them when the device is used. At boot, only a few drivers are present, the disk driver at minimum; the OS then queries the I/O bus for attached devices and loads their drivers from disk.

Device drivers are a major source of reliability and security failures: in 2003 drivers caused 85% of recently reported Windows XP failures, and Linux drivers had seven times the coding error rate of the rest of the kernel ([Swift et al., SOSP 2003](https://nooks.cs.washington.edu/nooks-sosp.pdf)). Five mitigations are in use.

- **Code inspection**: vendors test and inspect drivers before allowing them in the kernel.
- **Bug tracking**: after a crash, the OS sends the configuration and kernel stack to a central database for analysis.
- **User-level drivers**: Apple and Microsoft push new drivers to run at user level, away from kernel data structures, at some performance cost.
- **Drivers in a virtual machine**: legacy kernel-mode drivers run inside a guest OS, so their bugs corrupt only the guest.
- **Driver sandboxing**: drivers run in a restricted environment inside the kernel, with less overhead than a virtual machine.

### Microkernels

A microkernel runs as much of the OS as possible in user mode. The window server in macOS and the X server or Wayland compositor on Linux are familiar user-level components. Applications rarely see the difference, since user-level libraries either call a server process directly or make system calls that the kernel redirects. Crossing between user and kernel mode costs enough that most modern systems adopt a hybrid design.

## Exercises

The exercises are reproduced from the chapter without answers.

1. Can UNIX fork return an error? Why or why not?

2. Can UNIX exec return an error? Why or why not?

3. What happens if we run the following program on UNIX?

   ```c
   main() {
       while (fork() >= 0)
           ;
   }
   ```

4. Explain what must happen for UNIX wait to return immediately (and successfully).

5. Suppose you were the instructor of a very large introductory programming class. Explain (in English) how you would use UNIX system calls to automate testing of submitted homework assignments.

6. What happens if you run "exec csh" in a UNIX shell? Why?

7. What happens if you run "exec ls" in a UNIX shell? Why?

8. How many processes are created if the following program is run?

   ```c
   main(int argc, char ** argv) {
       forkthem(5);
   }
   void forkthem(int n) {
       if (n > 0) {
           fork();
           forkthem(n-1);
       }
   }
   ```
9. Consider the following program:

   ```c
   main (int argc, char ** argv) {
       int child = fork();
       int x = 5;

       if (child == 0) {
           x += 5;
       } else {
           child = fork();
           x += 10;
           if(child) {
               x += 5;
           }
       }
   }
   ```

   How many different copies of the variable x are there? What are their values when their process finishes?
10. What is the output of the following programs? (Please try to solve the problem without compiling and running the programs.)

    - Program 1:

      ```c
      main() {
          int val = 5;
          int pid;

          if (pid = fork())
              wait(pid);
          val++;
          printf("%d\n", val);
          return val;
      }
      ```

    - Program 2:
      ```c
      main() {
          int val = 5;
          int pid;
          if (pid = fork())
              wait(pid);
          else
              exit(val);
          val++;
          printf("%d\n", val);
          return val;
      }
      ```
11. Implement a simple Linux shell in C capable of executing a sequence of programs that communicate through a pipe. For example, if the user types ls | wc, your program should fork off the two programs, which together will calculate the number of files in the directory. For this, you will need to use several of the Linux system calls described in this chapter: fork, exec, open, close, pipe, dup2, and wait. Note: You will need to replace stdin and stdout in the child process with the pipe file descriptors; that is the role of dup2.
12. Extend the shell implemented above to support foreground and background tasks, as well as job control: suspend, resume, and kill.

## Related notes

- [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|the kernel abstraction]]
- [[systems/operating-systems/kernels-and-processes/handle-tables|Handle Tables]]
- [[systems/operating-systems/kernels-and-processes/components|Components of an OS]]
- [[systems/research/os-and-virtualization/unix-timesharing-system|The Unix Timesharing System]]
- [[systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts|Objects Handles and Reference Counts]]
- [[systems/networks/sockets|Socket Reference]]
