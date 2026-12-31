//@ from google/leveldb 1.23 db/db_impl.cc BSD-3-Clause
//@ lines 1115-1160
Status DBImpl::Get(const ReadOptions& options, const Slice& key,
                   std::string* value) {
  Status s;
  MutexLock l(&mutex_);
  SequenceNumber snapshot;
  if (options.snapshot != nullptr) {
    snapshot =
        static_cast<const SnapshotImpl*>(options.snapshot)->sequence_number();
  } else {
    snapshot = versions_->LastSequence();
  }
//@ drop 1126-1126 comments
  MemTable* mem = mem_;
  MemTable* imm = imm_;
  Version* current = versions_->current();
  mem->Ref();
  if (imm != nullptr) imm->Ref();
  current->Ref();
//@ drop 1133-1133 comments
//@ fold 1134-1135 Statistics that can start a compaction
  bool have_stat_update = false;
  Version::GetStats stats;
//@ end
//@ drop 1136-1137 comments
  {
    mutex_.Unlock();
//@ drop 1140-1140 comments
    LookupKey lkey(key, snapshot);
    if (mem->Get(lkey, value, &s)) {
      // Done
    } else if (imm != nullptr && imm->Get(lkey, value, &s)) {
      // Done
    } else {
      s = current->Get(options, lkey, value, &stats);
      have_stat_update = true;
    }
    mutex_.Lock();
  }
//@ drop 1152-1152 comments
//@ fold 1153-1155 Start a compaction if a file was often searched in vain
  if (have_stat_update && current->UpdateStats(stats)) {
    MaybeScheduleCompaction();
  }
//@ end
  mem->Unref();
  if (imm != nullptr) imm->Unref();
  current->Unref();
  return s;
}
