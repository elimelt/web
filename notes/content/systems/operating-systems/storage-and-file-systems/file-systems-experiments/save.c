#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>

/* Replaces the file `name` in the open directory `dir`. */
int save(int dir, const char *name, const char *tmp,
         const char *text, size_t n)
{
  int fd = openat(dir, tmp, O_WRONLY|O_CREAT|O_TRUNC, 0644);
  if (fd < 0) return -1;

  while (n > 0) {
    ssize_t k = write(fd, text, n);
    if (k < 0) goto fail;
    text += k;
    n -= k;
  }
  if (fsync(fd) < 0) goto fail;
  if (close(fd) < 0) return -1;

  if (renameat(dir, tmp, dir, name) < 0) return -1;
  return fsync(dir);

fail:
  close(fd);
  return -1;
}
