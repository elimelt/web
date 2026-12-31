//@ from torvalds/linux v7.4 fs/binfmt_script.c GPL-2.0-only
//@ lines 34-138
static int load_script(struct linux_binprm *bprm)
{
	const char *i_name, *i_sep, *i_arg, *i_end, *buf_end;
	struct file *file;
	int retval;
//@ drop 39-40 comments
	if ((bprm->buf[0] != '#') || (bprm->buf[1] != '!'))
		return -ENOEXEC;
//@ cut 43-131 Parse the line, and put the interpreter's name in front of the arguments
	file = open_exec(i_name);
//@ fold 133-134 Return an error
	if (IS_ERR(file))
		return PTR_ERR(file);
//@ end

	bprm->interpreter = file;
	return 0;
}
