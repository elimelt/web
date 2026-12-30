// Three writes, straight to the kernel: descriptor 1, 2, then 1 again.
#include <unistd.h>

int main(void) {
  write(1, "one\n", 4);
  write(2, "ERROR\n", 6);
  write(1, "two\n", 4);
}
