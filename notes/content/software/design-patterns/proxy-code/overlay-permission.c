//@ from torvalds/linux v7.4 fs/overlayfs/inode.c GPL-2.0-only
//@ lines 318-350
int ovl_permission(const struct mnt_idmap *idmap,
		   struct inode *inode, int mask)
{
//@ fold 321-331 Find the underlying file
	struct inode *upperinode = ovl_inode_upper(inode);
	struct inode *realinode;
	struct path realpath;
	int err;

	/* Careful in RCU walk mode */
	realinode = ovl_i_path_real(inode, &realpath);
	if (!realinode) {
		WARN_ON(!(mask & MAY_NOT_BLOCK));
		return -ECHILD;
	}
//@ end
//@ drop 332-336 comments
	err = generic_permission(idmap, inode, mask);
	if (err)
		return err;

//@ fold 341-346 A file that would be copied first only has to be readable
	if (!upperinode &&
	    !special_file(realinode->i_mode) && mask & MAY_WRITE) {
		mask &= ~(MAY_WRITE | MAY_APPEND);
		/* Make sure mounter can read file for copy up later */
		mask |= MAY_READ;
	}
//@ end
//@ drop 347-347 comments
	with_ovl_creds(inode->i_sb)
		return inode_permission(mnt_idmap(realpath.mnt), realinode, mask);
}
