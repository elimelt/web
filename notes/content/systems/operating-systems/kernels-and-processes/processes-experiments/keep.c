// Sets up one process's state, then reports it at three moments: before, in a
// forked child, and in the same process after exec of the same file.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
static int global = 1;
static void handler(int s) { (void)s; }
static void *idle(void *a) { for (;;) pause(); return a; }
static int threads(void) {
  char l[256]; int n = 0; FILE *f = fopen("/proc/self/status", "r");
  while (fgets(l, sizeof l, f)) sscanf(l, "Threads: %d", &n);
  fclose(f); return n;
}
static const char *disp(int s) {
  struct sigaction a; sigaction(s, 0, &a);
  return a.sa_handler == SIG_DFL ? "default" : a.sa_handler == SIG_IGN ? "ignored" : "handler";
}
static void report(const char *when) {
  sigset_t p, b; sigpending(&p); sigprocmask(0, 0, &b);
  struct itimerval it; getitimer(ITIMER_REAL, &it);
  stack_t ss; sigaltstack(0, &ss);
  struct rlimit rl; getrlimit(RLIMIT_CORE, &rl);
  // a process can't see its own record lock, so a child of it looks
  fflush(stdout); int own[2]; if (pipe(own)) exit(1);
  pid_t looker = fork(), holder;
  if (looker == 0) {
    struct flock lk = {.l_type = F_WRLCK}; fcntl(5, F_GETLK, &lk);
    holder = lk.l_type == F_UNLCK ? 0 : lk.l_pid;
    _exit(write(own[1], &holder, sizeof holder) != sizeof holder);
  }
  if (read(own[0], &holder, sizeof holder) != sizeof holder) exit(1);
  waitpid(looker, 0, 0); close(own[0]); close(own[1]);
  char cwd[256], name[17]; if (!getcwd(cwd, sizeof cwd)) exit(1); prctl(PR_GET_NAME, name);
  int pd; prctl(PR_GET_PDEATHSIG, &pd);
  struct itimerspec pt; int timer = timer_gettime(0, &pt) == 0;
  struct rusage ru; getrusage(RUSAGE_SELF, &ru);
  mode_t um = umask(0); umask(um);
  printf("%s\tpid=%d ppid=%d pgid=%d global=%d threads=%d comm=%s\n"
         "\tcwd=%s umask=%o nice=%d core_limit=%ld env=%s\n"
         "\tusr1=%s usr2=%s blocked_hup=%d pending_hup=%d altstack=%s\n"
         "\talarm=%ld posix_timer=%d pdeathsig=%d\n"
         "\tfd5=%s fd6(cloexec)=%s record_lock_held_by=%d cpu_ms=%ld\n",
         when, getpid(), getppid(), getpgrp(), global, threads(), name,
         cwd, um, getpriority(PRIO_PROCESS, 0), (long)rl.rlim_cur, getenv("KEEP") ? getenv("KEEP") : "-",
         disp(SIGUSR1), disp(SIGUSR2), sigismember(&b, SIGHUP), sigismember(&p, SIGHUP), ss.ss_flags & SS_DISABLE ? "none" : "set",
         (long)it.it_value.tv_sec + (it.it_value.tv_usec > 0), timer, pd,
         fcntl(5, F_GETFD) >= 0 ? "open" : "closed", fcntl(6, F_GETFD) >= 0 ? "open" : "closed", holder,
         ru.ru_utime.tv_sec * 1000 + ru.ru_utime.tv_usec / 1000);
  fflush(stdout);
}
int main(int argc, char **argv) {
  if (argc > 1) { report("after exec"); return 7; }
  if (chdir("/usr")) return 1;
  umask(027); setpriority(PRIO_PROCESS, 0, 5);
  struct rlimit rl = {4096, 4096}; setrlimit(RLIMIT_CORE, &rl);
  setenv("KEEP", "yes", 1); global = 42;
  signal(SIGUSR1, handler); signal(SIGUSR2, SIG_IGN);
  sigset_t s; sigemptyset(&s); sigaddset(&s, SIGHUP); sigprocmask(SIG_BLOCK, &s, 0); raise(SIGHUP);
  static char alt[65536]; stack_t ss = {.ss_sp = alt, .ss_size = sizeof alt}; sigaltstack(&ss, 0);
  alarm(100); timer_t t; struct sigevent ev = {.sigev_notify = SIGEV_NONE}; timer_create(CLOCK_MONOTONIC, &ev, &t);
  prctl(PR_SET_PDEATHSIG, SIGUSR2);
  // a file of its own for 6: closing any descriptor of a file drops the locks on it
  dup2(open("/tmp", O_RDWR | O_TMPFILE, 0600), 5); dup3(1, 6, O_CLOEXEC);
  struct flock lk = {.l_type = F_WRLCK}; fcntl(5, F_SETLK, &lk);
  pthread_t th; pthread_create(&th, 0, idle, 0);
  for (volatile long i = 0; i < 60000000; i++);
  report("before");
  fflush(stdout);
  if (fork() == 0) { report("forked child"); _exit(3); }
  wait(0);
  char *av[] = {argv[0], "x", 0};
  execv("/proc/self/exe", av);
}
