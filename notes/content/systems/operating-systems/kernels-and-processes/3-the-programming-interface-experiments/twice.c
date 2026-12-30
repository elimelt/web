// Prints once, forks once. How many lines come out?
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>
int main(void) {
  printf("hello\n");
  if (fork() > 0) wait(NULL);
}
