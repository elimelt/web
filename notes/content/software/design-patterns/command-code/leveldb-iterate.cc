//@ from google/leveldb 1.23 db/write_batch.cc BSD-3-Clause
//@ lines 42-80
Status WriteBatch::Iterate(Handler* handler) const {
  Slice input(rep_);
//@ fold 44-46 Check the length of the header
  if (input.size() < kHeader) {
    return Status::Corruption("malformed WriteBatch (too small)");
  }
//@ end
//@ drop 47-47 comments
  input.remove_prefix(kHeader);
  Slice key, value;
  int found = 0;
  while (!input.empty()) {
    found++;
    char tag = input[0];
    input.remove_prefix(1);
    switch (tag) {
      case kTypeValue:
        if (GetLengthPrefixedSlice(&input, &key) &&
            GetLengthPrefixedSlice(&input, &value)) {
          handler->Put(key, value);
        } else {
          return Status::Corruption("bad WriteBatch Put");
        }
        break;
      case kTypeDeletion:
//@ fold 65-69 Delete, in the same way
        if (GetLengthPrefixedSlice(&input, &key)) {
          handler->Delete(key);
        } else {
          return Status::Corruption("bad WriteBatch Delete");
        }
//@ end
        break;
      default:
        return Status::Corruption("unknown WriteBatch tag");
    }
  }
//@ fold 75-79 Compare the count with the header
  if (found != WriteBatchInternal::Count(this)) {
    return Status::Corruption("WriteBatch has wrong count");
  } else {
    return Status::OK();
  }
//@ end
}
