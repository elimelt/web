//@ from torvalds/linux v7.4 lib/once.c GPL-2.0
//@ lines 42-67
bool __do_once_start(bool *done, unsigned long *flags)
	__acquires(once_lock)
{
	spin_lock_irqsave(&once_lock, *flags);
	if (*done) {
		spin_unlock_irqrestore(&once_lock, *flags);
//@ drop 48-51 comments
		__acquire(once_lock);
		return false;
	}

	return true;
}
//@ drop 58-59 the export to modules
void __do_once_done(bool *done, struct static_key_true *once_key,
		    unsigned long *flags, struct module *mod)
	__releases(once_lock)
{
	*done = true;
	spin_unlock_irqrestore(&once_lock, *flags);
	once_disable_jump(once_key, mod);
}
