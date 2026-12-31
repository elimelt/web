//@ from torvalds/linux v7.4 fs/filesystems.c GPL-2.0
//@ lines 382-412
static struct file_system_type *__get_fs_type(const char *name, int len)
{
	struct file_system_type *fs;
//@ drop 385-385 comments
	guard(rcu)();
	fs = find_filesystem(name, len);
	if (fs && !try_module_get(fs->owner))
		fs = NULL;
	return fs;
}

struct file_system_type *get_fs_type(const char *name)
{
	struct file_system_type *fs;
	const char *dot = strchr(name, '.');
	int len = dot ? dot - name : strlen(name);
//@ drop 398-398 comments
	fs = __get_fs_type(name, len);
	if (!fs && (request_module("fs-%.*s", len, name) == 0)) {
		fs = __get_fs_type(name, len);
//@ fold 402-404 Warn if the module loaded but didn't register the name
		if (!fs)
			pr_warn_once("request_module fs-%.*s succeeded, but still no fs?\n",
				     len, name);
//@ end
	}
//@ drop 406-406 comments
//@ fold 407-410 Accept a name with a dot only from a file system that takes subtypes
	if (dot && fs && !(fs->fs_flags & FS_HAS_SUBTYPE)) {
		put_filesystem(fs);
		fs = NULL;
	}
//@ end
	return fs;
}
