//@ from torvalds/linux v7.4 net/ipv4/fib_frontend.c GPL-2.0-or-later
//@ lines 1506-1571
static int fib_netdev_event(struct notifier_block *this, unsigned long event, void *ptr)
{
//@ fold 1508-1514 Unpack the event
	struct net_device *dev = netdev_notifier_info_to_dev(ptr);
	struct netdev_notifier_changeupper_info *upper_info = ptr;
	struct netdev_notifier_info_ext *info_ext = ptr;
	struct in_device *in_dev;
	struct net *net = dev_net(dev);
	struct in_ifaddr *ifa;
	unsigned int flags;
//@ end

	if (event == NETDEV_UNREGISTER) {
		fib_disable_ip(dev, event, true);
		rt_flush_dev(dev);
		return NOTIFY_DONE;
	}

//@ fold 1522-1525 Ignore an interface without an IPv4 configuration
	in_dev = __in_dev_get_rtnl(dev);
	if (!in_dev)
		return NOTIFY_DONE;

//@ end
	switch (event) {
	case NETDEV_UP:
		in_dev_for_each_ifa_rtnl(ifa, in_dev) {
			fib_add_ifaddr(ifa);
		}
//@ fold 1531-1535 Revive multipath routes, invalidate cached routes
#ifdef CONFIG_IP_ROUTE_MULTIPATH
		fib_sync_up(dev, RTNH_F_DEAD);
#endif
		atomic_inc(&net->ipv4.dev_addr_genid);
		rt_cache_flush(net);
//@ end
		break;
	case NETDEV_DOWN:
		fib_disable_ip(dev, event, false);
		break;
//@ fold 1540-1560 Changes of carrier, MTU and master device
	case NETDEV_CHANGE:
		flags = netif_get_flags(dev);
		if (flags & (IFF_RUNNING | IFF_LOWER_UP))
			fib_sync_up(dev, RTNH_F_LINKDOWN);
		else
			fib_sync_down_dev(dev, event, false);
		rt_cache_flush(net);
		break;
	case NETDEV_CHANGEMTU:
		fib_sync_mtu(dev, info_ext->ext.mtu);
		rt_cache_flush(net);
		break;
	case NETDEV_CHANGEUPPER:
		upper_info = ptr;
		/* flush all routes if dev is linked to or unlinked from
		 * an L3 master device (e.g., VRF)
		 */
		if (upper_info->upper_dev &&
		    netif_is_l3_master(upper_info->upper_dev))
			fib_disable_ip(dev, NETDEV_DOWN, true);
		break;
//@ end
	}
	return NOTIFY_DONE;
}
//@ drop 1564-1564 comments
//@ fold 1565-1568 The same for address changes
static struct notifier_block fib_inetaddr_notifier = {
	.notifier_call = fib_inetaddr_event,
};

//@ end
static struct notifier_block fib_netdev_notifier = {
	.notifier_call = fib_netdev_event,
};
