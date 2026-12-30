// OSPP's readers/writers lock, in C: many readers at once, or one writer.
typedef struct {
  pthread_mutex_t m;
  pthread_cond_t readGo, writeGo;
  int readers, writers;  // inside now
  int waitingWriters;
} rwlock;

void startRead(rwlock *l) {
  pthread_mutex_lock(&l->m);
  while (l->writers || l->waitingWriters)
    pthread_cond_wait(&l->readGo, &l->m);
  l->readers++;
  pthread_mutex_unlock(&l->m);
}
void doneRead(rwlock *l) {
  pthread_mutex_lock(&l->m);
  if (--l->readers == 0)
    pthread_cond_signal(&l->writeGo);
  pthread_mutex_unlock(&l->m);
}
void startWrite(rwlock *l) {
  pthread_mutex_lock(&l->m);
  l->waitingWriters++;
  while (l->writers || l->readers)
    pthread_cond_wait(&l->writeGo, &l->m);
  l->waitingWriters--;
  l->writers = 1;
  pthread_mutex_unlock(&l->m);
}
void doneWrite(rwlock *l) {
  pthread_mutex_lock(&l->m);
  l->writers = 0;
  if (l->waitingWriters)
    pthread_cond_signal(&l->writeGo);
  else
    pthread_cond_broadcast(&l->readGo);
  pthread_mutex_unlock(&l->m);
}
