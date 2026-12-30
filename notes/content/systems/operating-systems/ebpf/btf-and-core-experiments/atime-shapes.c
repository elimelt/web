// struct inode with its access time as three ranges of kernels name it. The
// other members are made up, so that the time isn't at offset 0.
struct inode {
	unsigned long i_ino;
	unsigned int i_nlink;
	unsigned int i_rdev;
	long long i_size;
#if SHAPE == 6
	struct { long long tv_sec; long tv_nsec; } i_atime;
#elif SHAPE == 7
	struct { long long tv_sec; long tv_nsec; } __i_atime;
#else
	long long i_atime_sec, i_mtime_sec, i_ctime_sec;
	unsigned int i_atime_nsec;
#endif
};
#ifdef __bpf__
struct inode *x;
#endif
