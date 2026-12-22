#include <signal.h>
#include <unistd.h>
static void on(int s){_exit(0);}
int main(){signal(SIGTERM,on);signal(SIGINT,on);for(;;)pause();}
