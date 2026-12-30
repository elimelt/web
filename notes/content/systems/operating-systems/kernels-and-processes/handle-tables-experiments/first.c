// Prints the number that the first open returns, on descriptor 2.
#include <fcntl.h>
#include <stdio.h>

int main(void) {
  fprintf(stderr, "%d\n", open("/dev/null", O_RDONLY));
}
