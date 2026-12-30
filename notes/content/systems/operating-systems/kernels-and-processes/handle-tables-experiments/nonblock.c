// Asks that reads of descriptor 0 fail instead of waiting, and exits.
#include <fcntl.h>

int main(void) {
  fcntl(0, F_SETFL, fcntl(0, F_GETFL) | O_NONBLOCK);
}
