//@ from torvalds/linux v7.4 include/linux/list.h GPL-2.0
//@ lines 165-176
static __always_inline void __list_add(struct list_head *new,
				       struct list_head *prev,
				       struct list_head *next)
{
//@ fold 169-170 With debugging or hardening on, check the neighbours
	if (!__list_add_valid(new, prev, next))
		return;
//@ end
//@ drop 171-171 comments
	next->prev = new;
	new->next = next;
	new->prev = prev;
	WRITE_ONCE(prev->next, new);
}
//@ lines 239-243
static inline void __list_del(struct list_head * prev, struct list_head * next)
{
	next->prev = prev;
	WRITE_ONCE(prev->next, next);
}
