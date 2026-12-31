//@ from torvalds/linux v7.4 fs/eventpoll.c GPL-2.0-or-later
//@ lines 252-288
struct epitem {
	union {
//@ drop 254-254 comments
		struct rb_node rbn;
//@ drop 256-256 comments
		struct rcu_head rcu;
	};
//@ drop 259-260 comments
	struct list_head rdllink;
//@ drop 262-268 comments
	struct epitem *ovflist_next;
//@ drop 270-271 comments
	struct epoll_key ffd;

//@ fold 274-278 Links to the wait queues and to the epoll instance
	/* List containing poll wait queues */
	struct eppoll_entry *pwqlist;

	/* The "container" of this item */
	struct eventpoll *ep;
//@ end
//@ drop 279-280 comments
	struct hlist_node fllink;
//@ drop 282-282 comments
//@ fold 283-287 Which events to report, and keeping the machine awake
	/* wakeup_source used when EPOLLWAKEUP is set */
	struct wakeup_source __rcu *ws;

	/* The structure that describe the interested events and the source fd */
	struct epoll_event event;
//@ end
};
