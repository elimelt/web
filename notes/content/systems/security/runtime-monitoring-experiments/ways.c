// Opens one file in several ways and prints what each observer logged for it.
// Runs as init of a throwaway virtual machine (see guest.sh) on Linux 7.2 or
// later with BTF and the bpf security module. Each observer runs alone, in a
// process of its own, so that none loads a page or a name for another.
#define _GNU_SOURCE
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/audit.h>
#include <linux/io_uring.h>
#include <linux/netlink.h>
#include <linux/openat2.h>
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/fanotify.h>
#include <sys/mman.h>
#include <sys/mount.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

#define SENSORS 4
struct event { unsigned sensor; int len; unsigned long long inode; char name[64]; };
static const char *label[SENSORS] = {"openat", "calls", "sleepable", "file_open"};
static struct event last;
static int seen;

static int on_event(void *c, void *data, size_t n) {
  struct event *e = data;
  last = *e;
  if (e->len < 0) last.name[0] = 0;
  seen++;
  return 0;
}

static struct ring_buffer *ring;
static int attach(int only) { // one sensor at a time, so that none loads a page for another
  struct bpf_object *o = bpf_object__open_file("/sensors.bpf.o", 0);
  unsigned me = getpid();
  bpf_map__set_initial_value(bpf_object__find_map_by_name(o, ".rodata"), &me, sizeof me);
  const char *program[SENSORS] = {"log_openat", "log_open_calls", "log_openat_sleepable", "log_file"};
  struct bpf_program *p, *want = bpf_object__find_program_by_name(o, program[only]);
  bpf_object__for_each_program(p, o) bpf_program__set_autoload(p, p == want);
  if (bpf_object__load(o)) return 1;
  if (!bpf_program__attach(want)) { printf("attach %s: %s\n", program[only], strerror(errno)); return 1; }
  ring = ring_buffer__new(bpf_map__fd(bpf_object__find_map_by_name(o, "ring")), on_event, 0, 0);
  return 0;
}
static void clear(void) { ring_buffer__consume(ring); seen = 0; }

/* --- audit ------------------------------------------------------------------- */
static int au;
static int au_send(int type, void *p, size_t n) {
  struct { struct nlmsghdr h; char b[8900]; } m = {0};
  m.h.nlmsg_len = NLMSG_LENGTH(n); m.h.nlmsg_type = type; m.h.nlmsg_flags = NLM_F_REQUEST | NLM_F_ACK;
  memcpy(NLMSG_DATA(&m.h), p, n);
  struct sockaddr_nl k = {.nl_family = AF_NETLINK};
  sendto(au, &m, m.h.nlmsg_len, 0, (void *)&k, sizeof k);
  char r[9000];
  for (int i = 0; i < 100; i++) {
    ssize_t g = recv(au, r, sizeof r, MSG_DONTWAIT); struct nlmsghdr *h = (void *)r;
    if (g < 0) { usleep(1000); continue; }
    if (h->nlmsg_type == NLMSG_ERROR) return ((struct nlmsgerr *)NLMSG_DATA(h))->error;
  }
  return -ETIME;
}
static const struct rule { const char *name; int list, perm, path; } rules[] = {
  {"audit -w FILE -p r", AUDIT_FILTER_EXIT, 1, 1},
  {"audit -a always,exit -F path=FILE", AUDIT_FILTER_EXIT, 0, 1},
  {"audit -a always,io_uring -S openat -F path=FILE", AUDIT_FILTER_URING_EXIT, 0, 1},
  {"audit -a always,io_uring -S openat", AUDIT_FILTER_URING_EXIT, 0, 0},
};
static void audit_rule(int what, const struct rule *r, const char *file) {
  struct { struct audit_rule_data r; char b[128]; } w = {0};
  w.r.flags = r->list; w.r.action = AUDIT_ALWAYS;
  if (r->list == AUDIT_FILTER_EXIT) memset(w.r.mask, 0xff, sizeof w.r.mask);
  else w.r.mask[0] = 1u << IORING_OP_OPENAT;
  int f = 0;
  if (r->path) {
    w.r.fields[f] = AUDIT_WATCH; w.r.fieldflags[f] = AUDIT_EQUAL; w.r.values[f++] = strlen(file);
    strcpy(w.r.buf, file); w.r.buflen = strlen(file);
  }
  if (r->perm) { w.r.fields[f] = AUDIT_PERM; w.r.fieldflags[f] = AUDIT_EQUAL; w.r.values[f++] = AUDIT_PERM_READ; }
  w.r.field_count = f;
  int e = au_send(what, &w, sizeof w.r + w.r.buflen);
  if (e) printf("# audit rule %s: %d\n", r->name, e);
}
// Without an audit daemon the records go to the kernel log, ten in five seconds.
static int kmsg;
static void audit_read(char *out, size_t cap) {
  char b[2048]; out[0] = 0; usleep(5500000);
  for (ssize_t n; (n = read(kmsg, b, sizeof b - 1)) > 0 || errno == EPIPE;) {
    if (n < 0) { errno = 0; continue; }
    b[n] = 0; char *t = strstr(b, "audit: type=");
    if (!t) continue;
    t[strcspn(t, "\n")] = 0;
    for (char *q = t; *q; q++) if (*q == '"') *q = '\'';
    snprintf(out + strlen(out), cap - strlen(out), "%s%s", out[0] ? "\\n" : "", t + 7);
  }
}

/* --- ways to open ------------------------------------------------------------ */
static int uring_open(int dfd, const char *path) {
  struct io_uring_params P = {0};
  int r = syscall(SYS_io_uring_setup, 2, &P);
  if (r < 0) return -1;
  char *sq = mmap(0, P.sq_off.array + P.sq_entries * 4, 3, MAP_SHARED | MAP_POPULATE, r, IORING_OFF_SQ_RING);
  char *cq = mmap(0, P.cq_off.cqes + P.cq_entries * sizeof(struct io_uring_cqe), 3, MAP_SHARED | MAP_POPULATE, r, IORING_OFF_CQ_RING);
  struct io_uring_sqe *s = mmap(0, P.sq_entries * sizeof *s, 3, MAP_SHARED | MAP_POPULATE, r, IORING_OFF_SQES);
  memset(s, 0, sizeof *s);
  s->opcode = IORING_OP_OPENAT; s->fd = dfd; s->addr = (unsigned long)path; s->open_flags = O_RDONLY;
  *(unsigned *)(sq + P.sq_off.array) = 0;
  __atomic_store_n((unsigned *)(sq + P.sq_off.tail), 1, __ATOMIC_RELEASE);
  if (syscall(SYS_io_uring_enter, r, 1, 1, IORING_ENTER_GETEVENTS, 0, 0) < 0) return -1;
  int fd = ((struct io_uring_cqe *)(cq + P.cq_off.cqes))->res;
  close(r);
  if (fd < 0) { errno = -fd; return -1; }
  return fd;
}

#define FULL "/srv/secret"
#define FANOTIFY SENSORS
#define AUDIT (SENSORS + 1)
static const char *id[] = {"openat", "open", "openat2", "symlink", "relative", "io_uring", "handle", "cold",
                           "hardlink", "chroot", "missing", "refused", "o_path", "kept", "handle_two_names"};
#define WAYS (int)(sizeof id / sizeof *id)

static int ways(int observer) {
  int dir = open("/srv", O_PATH | O_DIRECTORY), root = open("/", O_PATH | O_DIRECTORY), srv = open("/srv", O_RDONLY | O_DIRECTORY);
  struct { struct file_handle h; char b[128]; } fh = {.h.handle_bytes = 128};
  int mid;
  if (name_to_handle_at(AT_FDCWD, FULL, &fh.h, &mid, 0)) perror("# handle");
  int pf = open("/page", O_CREAT | O_RDWR, 0600);
  char page[4096] = FULL;
  if (write(pf, page, 4096) != 4096) return 1;
  char *cold = mmap(0, 4096, PROT_READ, MAP_SHARED, pf, 0);
  int kept = open(FULL, O_RDONLY);
  struct stat st; stat(FULL, &st);
  int fa = -1; static char text[8192];
  if (observer < SENSORS && attach(observer)) return 1;
  if (observer == FANOTIFY) {
    fa = fanotify_init(FAN_CLASS_NOTIF | FAN_NONBLOCK, O_RDONLY);
    if (fanotify_mark(fa, FAN_MARK_ADD, FAN_OPEN | FAN_EVENT_ON_CHILD, AT_FDCWD, "/srv")) perror("# fanotify");
  }
  if (observer >= AUDIT) { kmsg = open("/dev/kmsg", O_RDONLY | O_NONBLOCK); audit_read(text, sizeof text); }
  for (int i = 0; i < WAYS; i++) {
    if (observer > AUDIT + 1 && i != 5 && i != 6) continue; // the ways the first rule misses
    if (i == 7) madvise(cold, 4096, MADV_DONTNEED);
    if (i == 8 && link(FULL, "/srv/notes")) perror("# link"); // a second name, from here on
    if (i == 9 && chroot("/srv")) perror("# chroot");
    if (i == 11 && syscall(SYS_setresuid, -1, 1000, -1)) perror("# uid");
    if (observer < SENSORS) clear();
    int fd = -1; char b; errno = 0;
    struct open_how how = {.flags = O_RDONLY};
    switch (i) {
    case 0: fd = syscall(SYS_openat, AT_FDCWD, FULL, O_RDONLY); break;
    case 1: fd = syscall(SYS_open, FULL, O_RDONLY); break;
    case 2: fd = syscall(SYS_openat2, AT_FDCWD, FULL, &how, sizeof how); break;
    case 3: fd = syscall(SYS_openat, AT_FDCWD, "/srv/readme", O_RDONLY); break;
    case 4: fd = syscall(SYS_openat, dir, "secret", O_RDONLY); break;
    case 5: fd = uring_open(AT_FDCWD, FULL); break;
    case 6: case 14: fd = syscall(SYS_open_by_handle_at, srv, &fh.h, O_RDONLY); break;
    case 7: fd = syscall(SYS_openat, AT_FDCWD, cold, O_RDONLY); break;
    case 8: fd = syscall(SYS_openat, AT_FDCWD, "/srv/notes", O_RDONLY); break;
    case 9: fd = syscall(SYS_openat, AT_FDCWD, "/secret", O_RDONLY); break;
    case 10: fd = syscall(SYS_openat, AT_FDCWD, "/srv/secrets", O_RDONLY); break;
    case 11: fd = syscall(SYS_openat, AT_FDCWD, FULL, O_RDONLY); break;
    case 12: fd = syscall(SYS_openat, AT_FDCWD, FULL, O_PATH); break;
    case 13: fd = dup(kept); if (read(fd, &b, 1) != 1) perror("# read"); break;
    }
    int e = errno;
    if (i == 9) { if (fchdir(root) || chroot(".")) perror("# back"); }
    if (i == 11) syscall(SYS_setresuid, -1, 0, -1);
    struct stat got = {0};
    if (fd >= 0) fstat(fd, &got);
    printf("{\"observer\":\"%s\",\"way\":\"%s\",\"result\":\"%s\",\"same_file\":%s,\"log\":",
           observer < SENSORS ? label[observer] : observer == FANOTIFY ? "fanotify" : rules[observer - AUDIT].name, id[i],
           fd >= 0 ? "ok" : strerrorname_np(e), fd >= 0 && got.st_ino == st.st_ino ? "true" : "false");
    if (observer < SENSORS) {
      ring_buffer__consume(ring);
      if (!seen) printf("null");
      else printf("{\"lines\":%d,\"len\":%d,\"name\":\"%s\",\"inode\":%s}", seen, last.len, last.name, last.inode == st.st_ino ? "true" : "false");
    } else if (observer == FANOTIFY) {
      char buf[4096]; ssize_t n = read(fa, buf, sizeof buf); text[0] = 0;
      for (struct fanotify_event_metadata *m = (void *)buf; n > 0 && FAN_EVENT_OK(m, n); m = FAN_EVENT_NEXT(m, n)) {
        char q[64], t[128] = {0}; sprintf(q, "/proc/self/fd/%d", m->fd);
        if (readlink(q, t, 127) > 0) snprintf(text + strlen(text), 256, "%s%s", text[0] ? " " : "", t);
        close(m->fd);
      }
      printf("\"%s\"", text);
    } else {
      audit_read(text, sizeof text);
      printf("\"%s\"", text);
    }
    puts("}");
    if (fd >= 0) close(fd);
  }
  unlink("/srv/notes");
  return 0;
}

/* --- the race ----------------------------------------------------------------- */
static volatile char *flip; static volatile int stop;
static void *writer(void *a) { while (!stop) { *flip = 'b'; *flip = 'a'; } return 0; }
static int race(int sensor, long n) {
  static char name[] = "/srv/a";
  struct stat a, s; pthread_t t;
  close(open("/srv/a", O_CREAT | O_RDWR, 0600)); close(open("/srv/b", O_CREAT | O_RDWR, 0600));
  stat("/srv/a", &a);
  if (attach(sensor)) return 1;
  flip = name + 5; pthread_create(&t, 0, writer, 0);
  long wrong = 0, none = 0, opened_b = 0;
  for (long i = 0; i < n; i++) {
    clear();
    int fd = syscall(SYS_openat, AT_FDCWD, name, O_RDONLY);
    fstat(fd, &s);
    ring_buffer__consume(ring);
    char real = s.st_ino == a.st_ino ? 'a' : 'b'; opened_b += real == 'b';
    if (!seen) none++; else wrong += last.name[5] != real;
    close(fd);
  }
  stop = 1; pthread_join(t, 0);
  printf("{\"observer\":\"%s\",\"race\":%ld,\"opened_b\":%ld,\"wrong\":%ld,\"no_line\":%ld}\n", label[sensor], n, opened_b, wrong, none);
  return 0;
}

#define CHILD(what) do { if (fork() == 0) _exit(what); wait(0); } while (0)
int main(void) {
  setbuf(stdout, 0);
  chmod("/", 0755);
  mkdir("/proc", 0755); mkdir("/sys", 0755); mkdir("/dev", 0755); mkdir("/srv", 0755);
  mount("p", "/proc", "proc", 0, 0); mount("s", "/sys", "sysfs", 0, 0);
  mount("t", "/sys/kernel/tracing", "tracefs", 0, 0); mount("t", "/srv", "tmpfs", 0, 0);
  mknod("/dev/kmsg", S_IFCHR | 0600, 1 << 8 | 11);
  int s = open(FULL, O_CREAT | O_RDWR, 0600);
  if (write(s, "x", 1) != 1 || symlink("secret", "/srv/readme")) perror("# files");
  close(s);
  printf("BEGIN %ld CPUs\n", sysconf(_SC_NPROCESSORS_ONLN));
  for (int o = 0; o <= FANOTIFY; o++) CHILD(ways(o));
  for (int o = 0; o < SENSORS; o++) CHILD(race(o, 20000));
  au = socket(AF_NETLINK, SOCK_RAW, NETLINK_AUDIT);
  struct audit_status on = {.mask = AUDIT_STATUS_ENABLED, .enabled = 1};
  if (au_send(AUDIT_SET, &on, sizeof on)) puts("# audit is off");
  for (int r = 0; r < 4; r++) { // audit follows only processes forked after it was switched on
    audit_rule(AUDIT_ADD_RULE, &rules[r], FULL);
    CHILD(ways(AUDIT + r));
    audit_rule(AUDIT_DEL_RULE, &rules[r], FULL);
  }
  puts("END");
  syscall(SYS_reboot, 0xfee1dead, 672274793, 0x01234567, 0);
}
