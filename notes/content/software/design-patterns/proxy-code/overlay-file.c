//@ from torvalds/linux v7.4 fs/overlayfs/file.c GPL-2.0-only
//@ lines 174-196
static struct file *ovl_real_file(const struct file *file)
{
	struct dentry *dentry = file_dentry(file);
	struct path realpath;
//@ fold 178-191 Directories, and files whose data are looked up late
	int err;

	if (d_is_dir(dentry)) {
		struct file *f = ovl_dir_real_file(file, false);

		if (WARN_ON_ONCE(!f))
			return ERR_PTR(-EIO);
		return f;
	}

	/* lazy lookup and verify of lowerdata */
	err = ovl_verify_lowerdata(dentry);
	if (err)
		return ERR_PTR(err);
//@ end
//@ drop 192-192 comments
	ovl_path_realdata(dentry, &realpath);
//@ drop 194-194 comments
	return ovl_real_file_path(file, &realpath);
}
//@ lines 122-172
static struct file *ovl_real_file_path(const struct file *file,
				       const struct path *realpath)
{
	struct ovl_file *of = file->private_data;
	struct file *realfile = of->realfile;

//@ fold 128-136 Check for a missing file
	if (WARN_ON_ONCE(!realpath->dentry))
		return ERR_PTR(-EIO);

	/*
	 * If the realfile that we want is not where the data used to be at
	 * open time, either we'd been copied up, or it's an fsync of a
	 * metacopied file.  We need the upperfile either way, so see if it
	 * is already opened and if it is not then open and store it.
	 */
//@ end
	if (unlikely(!ovl_is_real_file(realfile, realpath))) {
		struct file *upperfile = READ_ONCE(of->upperfile);
		struct file *old;
//@ drop 140-140 comments
		if (!upperfile) { /* Nobody opened upperfile yet */
			upperfile = ovl_open_realfile(file, realpath);
//@ fold 143-144 Return an error
			if (IS_ERR(upperfile))
				return upperfile;
//@ end
//@ drop 145-146 comments
			old = cmpxchg_release(&of->upperfile, NULL, upperfile);
//@ fold 148-151 If another thread was first, use its copy
			if (old) { /* Someone opened upperfile before us */
				fput(upperfile);
				upperfile = old;
			}
//@ end
		}
//@ fold 153-158 Check the result
		/*
		 * Stored file must be from the right inode, unless someone's
		 * been corrupting the upper layer.
		 */
		if (WARN_ON_ONCE(!ovl_is_real_file(upperfile, realpath)))
			return ERR_PTR(-EIO);
//@ end

		realfile = upperfile;
	}
//@ drop 162-162 comments
//@ fold 163-169 Copy flags that have changed since the file was opened
	/* Did the flags change since open? */
	if (unlikely((file->f_flags ^ realfile->f_flags) & ~OVL_OPEN_FLAGS)) {
		int err = ovl_change_flags(realfile, file->f_flags);

		if (err)
			return ERR_PTR(err);
	}
//@ end
//@ drop 170-170 comments
	return realfile;
}
