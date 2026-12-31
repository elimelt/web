//@ from google/leveldb 1.23 include/leveldb/comparator.h BSD-3-Clause
//@ lines 20-55
class LEVELDB_EXPORT Comparator {
 public:
  virtual ~Comparator();
//@ drop 23-27 comments
  virtual int Compare(const Slice& a, const Slice& b) const = 0;
//@ drop 29-39 comments
  virtual const char* Name() const = 0;
//@ drop 41-47 comments
  virtual void FindShortestSeparator(std::string* start,
                                     const Slice& limit) const = 0;
//@ drop 50-53 comments
  virtual void FindShortSuccessor(std::string* key) const = 0;
};
