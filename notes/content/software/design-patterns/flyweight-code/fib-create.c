//@ from torvalds/linux v7.4 net/ipv4/fib_semantics.c GPL-2.0-or-later
//@ lines 1379-1608
struct fib_info *fib_create_info(struct fib_config *cfg,
				 struct netlink_ext_ack *extack)
{
//@ cut 1382-1560 Check the request and fill in a new entry, fi
link_it:
	ofi = fib_find_info(fi);
	if (ofi) {
//@ drop 1564-1564 comments
		fi->fib_dead = 1;
		free_fib_info(fi);
		refcount_inc(&ofi->fib_treeref);
		return ofi;
	}

	refcount_set(&fi->fib_treeref, 1);
	refcount_set(&fi->fib_clntref, 1);

	net->ipv4.fib_info_cnt++;
	hlist_add_head(&fi->fib_hash, fib_info_hash_bucket(fi));

//@ fold 1577-1594 Link the entry into two more tables, by source address and by device
	if (fi->fib_prefsrc) {
		struct hlist_head *head;

		head = fib_info_laddrhash_bucket(net, fi->fib_prefsrc);
		hlist_add_head(&fi->fib_lhash, head);
	}
	if (fi->nh) {
		list_add(&fi->nh_list, &nh->fi_list);
	} else {
		change_nexthops(fi) {
			struct hlist_head *head;

			if (!nexthop_nh->fib_nh_dev)
				continue;
			head = fib_nh_head(nexthop_nh->fib_nh_dev);
			hlist_add_head_rcu(&nexthop_nh->nh_hash, head);
		} endfor_nexthops(fi)
	}
//@ end
	return fi;
//@ cut 1596-1607 Free the new entry after an error
}
//@ lines 249-271
void fib_release_info(struct fib_info *fi)
{
	ASSERT_RTNL();
	if (fi && refcount_dec_and_test(&fi->fib_treeref)) {
		hlist_del(&fi->fib_hash);
		fi->fib_net->ipv4.fib_info_cnt--;

//@ fold 256-266 Remove the entry from the other tables
		if (fi->fib_prefsrc)
			hlist_del(&fi->fib_lhash);
		if (fi->nh) {
			list_del(&fi->nh_list);
		} else {
			change_nexthops(fi) {
				if (!nexthop_nh->fib_nh_dev)
					continue;
				hlist_del_rcu(&nexthop_nh->nh_hash);
			} endfor_nexthops(fi)
		}
//@ end
//@ drop 267-267 comments
		WRITE_ONCE(fi->fib_dead, 1);
		fib_info_put(fi);
	}
}
