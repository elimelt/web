// Call after every write; the file ends at `end` now.
// For one file at a time, since `sent` is static.
static void keep_up(int fd, off_t end, off_t window)
{
    static off_t sent;
    while (end - sent >= window) {
        // Start writing this window out. No waiting.
        sync_file_range(fd, sent, window,
                        SYNC_FILE_RANGE_WRITE);
        // Wait until the window before it is written.
        if (sent >= window)
            sync_file_range(fd, sent - window, window,
                            SYNC_FILE_RANGE_WAIT_BEFORE |
                            SYNC_FILE_RANGE_WRITE |
                            SYNC_FILE_RANGE_WAIT_AFTER);
        sent += window;
    }
}
