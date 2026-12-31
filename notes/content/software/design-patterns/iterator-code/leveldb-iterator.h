//@ from google/leveldb 1.23 include/leveldb/iterator.h BSD-3-Clause
//@ lines 24-81
class LEVELDB_EXPORT Iterator {
 public:
//@ fold 26-31 Constructor and destructor
  Iterator();

  Iterator(const Iterator&) = delete;
  Iterator& operator=(const Iterator&) = delete;

  virtual ~Iterator();
//@ end

//@ drop 33-34 comments
  virtual bool Valid() const = 0;
//@ drop 36-38 comments
  virtual void SeekToFirst() = 0;
//@ drop 40-42 comments
  virtual void SeekToLast() = 0;
//@ drop 44-47 comments
  virtual void Seek(const Slice& target) = 0;
//@ drop 49-52 comments
  virtual void Next() = 0;
//@ drop 54-57 comments
  virtual void Prev() = 0;
//@ drop 59-63 comments
  virtual Slice key() const = 0;
//@ drop 65-69 comments
  virtual Slice value() const = 0;
//@ drop 71-72 comments
  virtual Status status() const = 0;
//@ drop 74-79 comments
  using CleanupFunction = void (*)(void* arg1, void* arg2);
  void RegisterCleanup(CleanupFunction function, void* arg1, void* arg2);
