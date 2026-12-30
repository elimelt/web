// A queue of up to MAX items that threads share. One word is wrong.
static int items[MAX];
static unsigned front, nextEmpty;
static pthread_mutex_t m = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t added = PTHREAD_COND_INITIALIZER;
static pthread_cond_t removed = PTHREAD_COND_INITIALIZER;

void put(int item) {
  pthread_mutex_lock(&m);
  while (nextEmpty - front == MAX)
    pthread_cond_wait(&removed, &m);
  items[nextEmpty++ % MAX] = item;
  pthread_cond_signal(&added);
  pthread_mutex_unlock(&m);
}

int take(void) {
  pthread_mutex_lock(&m);
  if (nextEmpty == front)
    pthread_cond_wait(&added, &m);
  int item = items[front++ % MAX];
  pthread_cond_signal(&removed);
  pthread_mutex_unlock(&m);
  return item;
}
