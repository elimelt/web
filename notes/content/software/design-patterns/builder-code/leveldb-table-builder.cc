//@ from google/leveldb 1.23 table/table_builder.cc BSD-3-Clause
//@ lines 94-123
void TableBuilder::Add(const Slice& key, const Slice& value) {
  Rep* r = rep_;
  assert(!r->closed);
  if (!ok()) return;
//@ fold 98-100 Check that the key is greater than the last one
  if (r->num_entries > 0) {
    assert(r->options.comparator->Compare(key, Slice(r->last_key)) > 0);
  }
//@ end
//@ drop 101-101 comments
//@ fold 102-109 If a block was just written, add a separating key and its position to the index
  if (r->pending_index_entry) {
    assert(r->data_block.empty());
    r->options.comparator->FindShortestSeparator(&r->last_key, key);
    std::string handle_encoding;
    r->pending_handle.EncodeTo(&handle_encoding);
    r->index_block.Add(r->last_key, Slice(handle_encoding));
    r->pending_index_entry = false;
  }
//@ end
//@ drop 110-110 comments
//@ fold 111-116 Add the key to the filter, and remember it
  if (r->filter_block != nullptr) {
    r->filter_block->AddKey(key);
  }

  r->last_key.assign(key.data(), key.size());
  r->num_entries++;
//@ end
  r->data_block.Add(key, value);
//@ drop 118-118 comments
  const size_t estimated_block_size = r->data_block.CurrentSizeEstimate();
  if (estimated_block_size >= r->options.block_size) {
    Flush();
  }
}
//@ lines 198-253
Status TableBuilder::Finish() {
  Rep* r = rep_;
  Flush();
  assert(!r->closed);
  r->closed = true;
//@ drop 203-203 comments
//@ fold 204-226 Write the filter block and the block that points to it
  BlockHandle filter_block_handle, metaindex_block_handle, index_block_handle;

  // Write filter block
  if (ok() && r->filter_block != nullptr) {
    WriteRawBlock(r->filter_block->Finish(), kNoCompression,
                  &filter_block_handle);
  }

  // Write metaindex block
  if (ok()) {
    BlockBuilder meta_index_block(&r->options);
    if (r->filter_block != nullptr) {
      // Add mapping from "filter.Name" to location of filter data
      std::string key = "filter.";
      key.append(r->options.filter_policy->Name());
      std::string handle_encoding;
      filter_block_handle.EncodeTo(&handle_encoding);
      meta_index_block.Add(key, handle_encoding);
    }

    // TODO(postrelease): Add stats and other meta blocks
    WriteBlock(&meta_index_block, &metaindex_block_handle);
  }
//@ end
//@ drop 227-228 comments
  if (ok()) {
//@ fold 230-236 Add the index entry for the last data block
    if (r->pending_index_entry) {
      r->options.comparator->FindShortSuccessor(&r->last_key);
      std::string handle_encoding;
      r->pending_handle.EncodeTo(&handle_encoding);
      r->index_block.Add(r->last_key, Slice(handle_encoding));
      r->pending_index_entry = false;
    }
//@ end
    WriteBlock(&r->index_block, &index_block_handle);
  }
//@ drop 239-240 comments
  if (ok()) {
//@ fold 242-246 Encode the positions of the last two blocks
    Footer footer;
    footer.set_metaindex_handle(metaindex_block_handle);
    footer.set_index_handle(index_block_handle);
    std::string footer_encoding;
    footer.EncodeTo(&footer_encoding);
//@ end
    r->status = r->file->Append(footer_encoding);
//@ fold 248-250 Update the file's size
    if (r->status.ok()) {
      r->offset += footer_encoding.size();
    }
//@ end
  }
  return r->status;
}
