/* Board hooks for running under the Unicorn emulator: start/stop write a
   marker word so the harness can count only the timed region. */
#include "support.h"
volatile unsigned int trigger_marker;
void initialise_board(void) {}
void __attribute__((noinline)) start_trigger(void) { trigger_marker = 1; }
void __attribute__((noinline)) stop_trigger(void) { trigger_marker = 2; }
