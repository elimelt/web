//@ from google/leveldb 1.23 table/merger.cc BSD-3-Clause
//@ lines 55-79
void Next() override {
  assert(Valid());
//@ drop 57-62 comments
//@ fold 63-75 After a backward move, bring the other children past the current key
  if (direction_ != kForward) {
    for (int i = 0; i < n_; i++) {
      IteratorWrapper* child = &children_[i];
      if (child != current_) {
        child->Seek(key());
        if (child->Valid() &&
            comparator_->Compare(key(), child->key()) == 0) {
          child->Next();
        }
      }
    }
    direction_ = kForward;
  }
//@ end
//@ drop 76-76 comments
  current_->Next();
  FindSmallest();
}
//@ lines 148-161
void MergingIterator::FindSmallest() {
  IteratorWrapper* smallest = nullptr;
  for (int i = 0; i < n_; i++) {
    IteratorWrapper* child = &children_[i];
    if (child->Valid()) {
      if (smallest == nullptr) {
        smallest = child;
      } else if (comparator_->Compare(child->key(), smallest->key()) < 0) {
        smallest = child;
      }
    }
  }
  current_ = smallest;
}
