//@ from google/leveldb 1.23 db/version_set.cc BSD-3-Clause
//@ lines 910-946
while (reader.ReadRecord(&record, &scratch) && s.ok()) {
  ++read_records;
  VersionEdit edit;
  s = edit.DecodeFrom(record);
  if (s.ok()) {
    if (edit.has_comparator_ &&
        edit.comparator_ != icmp_.user_comparator()->Name()) {
      s = Status::InvalidArgument(
          edit.comparator_ + " does not match existing comparator ",
          icmp_.user_comparator()->Name());
    }
  }
//@ drop 922-922 comments
//@ fold 923-945 Apply the change, note file and sequence numbers
  if (s.ok()) {
    builder.Apply(&edit);
  }

  if (edit.has_log_number_) {
    log_number = edit.log_number_;
    have_log_number = true;
  }

  if (edit.has_prev_log_number_) {
    prev_log_number = edit.prev_log_number_;
    have_prev_log_number = true;
  }

  if (edit.has_next_file_number_) {
    next_file = edit.next_file_number_;
    have_next_file = true;
  }

  if (edit.has_last_sequence_) {
    last_sequence = edit.last_sequence_;
    have_last_sequence = true;
  }
//@ end
}
