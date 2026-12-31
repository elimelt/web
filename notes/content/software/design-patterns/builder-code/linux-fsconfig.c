//@ from torvalds/linux v7.4 fs/fsopen.c GPL-2.0-or-later
//@ lines 220-252
static int vfs_cmd_create(struct fs_context *fc, bool exclusive)
{
//@ fold 222-223 Variables
	struct super_block *sb;
	int ret;
//@ end

	if (fc->phase != FS_CONTEXT_CREATE_PARAMS)
		return -EBUSY;
//@ drop 227-227 comments
//@ fold 228-229 Check the caller's privileges
	if (!mount_capable(fc))
		return -EPERM;
//@ end
//@ drop 230-230 comments
	fc->phase = FS_CONTEXT_CREATING;
//@ fold 232-232 Record whether an existing file system may be shared
	fc->exclusive = exclusive;
//@ end
//@ drop 233-233 comments
	ret = vfs_get_tree(fc);
	if (ret) {
		fc->phase = FS_CONTEXT_FAILED;
		return ret;
	}
//@ drop 239-239 comments
//@ fold 240-249 Ask the security module, and unlock the file system
	sb = fc->root->d_sb;
	ret = security_sb_kern_mount(sb);
	if (unlikely(ret)) {
		fc_drop_locked(fc);
		fc->phase = FS_CONTEXT_FAILED;
		return ret;
	}

	/* vfs_get_tree() callchains will have grabbed @s_umount */
	up_write(&sb->s_umount);
//@ end
	fc->phase = FS_CONTEXT_AWAITING_MOUNT;
	return 0;
}
//@ lines 286-308
static int vfs_fsconfig_locked(struct fs_context *fc, int cmd,
			       struct fs_parameter *param)
{
//@ fold 289-293 If the context was used before, prepare it for changes
	int ret;

	ret = finish_clean_context(fc);
	if (ret)
		return ret;
//@ end
	switch (cmd) {
	case FSCONFIG_CMD_CREATE:
		return vfs_cmd_create(fc, false);
//@ fold 297-298 A second way to create it
	case FSCONFIG_CMD_CREATE_EXCL:
		return vfs_cmd_create(fc, true);
//@ end
	case FSCONFIG_CMD_RECONFIGURE:
		return vfs_cmd_reconfigure(fc);
	default:
		if (fc->phase != FS_CONTEXT_CREATE_PARAMS &&
		    fc->phase != FS_CONTEXT_RECONF_PARAMS)
			return -EBUSY;
//@ drop 305-305 comments
		return vfs_parse_fs_param(fc, param);
	}
}
