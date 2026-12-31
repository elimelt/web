//@ from torvalds/linux v7.4 fs/char_dev.c GPL-2.0
//@ lines 97-166
static struct char_device_struct *
__register_chrdev_region(unsigned int major, unsigned int baseminor,
			   int minorct, const char *name)
{
	struct char_device_struct *cd __free(kfree) = NULL;
	struct char_device_struct *curr, *prev = NULL;
	int ret;
	int i;
//@ drop 105-105 comments
//@ fold 106-116 Check the arguments
	if (major >= CHRDEV_MAJOR_MAX) {
		pr_err("CHRDEV \"%s\" major requested (%u) is greater than the maximum (%u)\n",
		       name, major, CHRDEV_MAJOR_MAX-1);
		return ERR_PTR(-EINVAL);
	}

	if (minorct > MINORMASK + 1 - baseminor) {
		pr_err("CHRDEV \"%s\" minor range requested (%u-%u) is out of range of maximum range (%u-%u) for a single major\n",
			name, baseminor, baseminor + minorct - 1, 0, MINORMASK);
		return ERR_PTR(-EINVAL);
	}
//@ end

	cd = kzalloc_obj(struct char_device_struct);
	if (cd == NULL)
		return ERR_PTR(-ENOMEM);

	guard(mutex)(&chrdevs_lock);

	if (major == 0) {
		ret = find_dynamic_major();
		if (ret < 0) {
//@ fold 127-128 Print an error
			pr_err("CHRDEV \"%s\" dynamic allocation region is full\n",
			       name);
//@ end
			return ERR_PTR(ret);
		}
		major = ret;
	}
//@ drop 133-133 comments
	ret = -EBUSY;
	i = major_to_index(major);
	for (curr = chrdevs[i]; curr; prev = curr, curr = curr->next) {
//@ fold 137-147 Pass over ranges that don't overlap the new one
		if (curr->major < major)
			continue;

		if (curr->major > major)
			break;

		if (curr->baseminor + curr->minorct <= baseminor)
			continue;

		if (curr->baseminor >= baseminor + minorct)
			break;
//@ end

		return ERR_PTR(ret);
	}
//@ drop 151-151 comments
//@ fold 152-163 Fill in the entry and link it into the list
	cd->major = major;
	cd->baseminor = baseminor;
	cd->minorct = minorct;
	strscpy(cd->name, name, sizeof(cd->name));

	if (!prev) {
		cd->next = curr;
		chrdevs[i] = cd;
	} else {
		cd->next = prev->next;
		prev->next = cd;
	}
//@ end

	return_ptr(cd);
}
