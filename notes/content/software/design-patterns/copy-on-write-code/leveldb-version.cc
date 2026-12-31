//@ from google/leveldb 1.23 db/version_set.cc BSD-3-Clause
//@ lines 777-860
Status VersionSet::LogAndApply(VersionEdit* edit, port::Mutex* mu) {
//@ fold 778-790 Fill in the other fields of the change
  if (edit->has_log_number_) {
    assert(edit->log_number_ >= log_number_);
    assert(edit->log_number_ < next_file_number_);
  } else {
    edit->SetLogNumber(log_number_);
  }

  if (!edit->has_prev_log_number_) {
    edit->SetPrevLogNumber(prev_log_number_);
  }

  edit->SetNextFile(next_file_number_);
  edit->SetLastSequence(last_sequence_);
//@ end
//@ drop 791-791 comments
  Version* v = new Version(this);
  {
    Builder builder(this, current_);
    builder.Apply(edit);
    builder.SaveTo(v);
  }
//@ fold 798-841 Write the change to a file, mostly without holding the mutex
  Finalize(v);

  // Initialize new descriptor log file if necessary by creating
  // a temporary file that contains a snapshot of the current version.
  std::string new_manifest_file;
  Status s;
  if (descriptor_log_ == nullptr) {
    // No reason to unlock *mu here since we only hit this path in the
    // first call to LogAndApply (when opening the database).
    assert(descriptor_file_ == nullptr);
    new_manifest_file = DescriptorFileName(dbname_, manifest_file_number_);
    edit->SetNextFile(next_file_number_);
    s = env_->NewWritableFile(new_manifest_file, &descriptor_file_);
    if (s.ok()) {
      descriptor_log_ = new log::Writer(descriptor_file_);
      s = WriteSnapshot(descriptor_log_);
    }
  }

  // Unlock during expensive MANIFEST log write
  {
    mu->Unlock();

    // Write new record to MANIFEST log
    if (s.ok()) {
      std::string record;
      edit->EncodeTo(&record);
      s = descriptor_log_->AddRecord(record);
      if (s.ok()) {
        s = descriptor_file_->Sync();
      }
      if (!s.ok()) {
        Log(options_->info_log, "MANIFEST write: %s\n", s.ToString().c_str());
      }
    }

    // If we just created a new descriptor file, install it by writing a
    // new CURRENT file that points to it.
    if (s.ok() && !new_manifest_file.empty()) {
      s = SetCurrentFile(env_, dbname_, manifest_file_number_);
    }

    mu->Lock();
  }
//@ end
//@ drop 842-843 comments
  if (s.ok()) {
    AppendVersion(v);
//@ fold 846-856 Note the log number, or clean up after an error
    log_number_ = edit->log_number_;
    prev_log_number_ = edit->prev_log_number_;
  } else {
    delete v;
    if (!new_manifest_file.empty()) {
      delete descriptor_log_;
      delete descriptor_file_;
      descriptor_log_ = nullptr;
      descriptor_file_ = nullptr;
      env_->RemoveFile(new_manifest_file);
    }
//@ end
  }
//@ drop 858-858 comments
  return s;
}
//@ lines 760-775
void VersionSet::AppendVersion(Version* v) {
  // Make "v" current
//@ fold 762-763 Two assertions
  assert(v->refs_ == 0);
  assert(v != current_);
//@ end
  if (current_ != nullptr) {
    current_->Unref();
  }
  current_ = v;
  v->Ref();
//@ drop 769-774 a list of all versions that are in use
}
//@ lines 455-462
void Version::Unref() {
//@ drop 456-457 assertions
  --refs_;
  if (refs_ == 0) {
    delete this;
  }
}
