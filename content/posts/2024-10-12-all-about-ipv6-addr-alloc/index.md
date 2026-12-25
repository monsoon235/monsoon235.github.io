---
title: "All About IPv6 Address Allocation"
date: 2024-10-12
slug: 2024-10-12-all-about-ipv6-addr-alloc
tags:
  - network
  - router
  - ipv6
  - slaac
  - dhcp
  - dhcpv6
  - dhcpv6-pd
---

## Preface

IPv4 has only one way to assign addresses dynamically, DHCP. IPv6 has two, SLAAC and DHCPv6, and DHCPv6 also has an extension called PD (Prefix Delegation). The three interact with one another, so far more goes wrong with IPv6 address allocation than with IPv4. Most tutorials you can find only fix the problem on the surface: they are vague about the technical details behind it and never really get to the bottom of how IPv6 differs from IPv4.

This post takes the teach-a-man-to-fish approach: it starts from the basic concepts and explains how the three IPv6 address allocation methods work, so that you can sort out even the thorniest IPv6 allocation problems for good.

## Basic IPv6 Concepts

### LLA (Link-Local Address) and EUI-64

LLAs were actually already around in IPv4: when DHCP isn't working, some operating systems assign the network interface an address in `169.254.0.0/16` for temporary point-to-point communication. But they don't matter much in IPv4. They're a fallback you could do without, showing up only when DHCP fails, which is why most people (me included) didn't learn that LLAs existed until IPv6 became widespread.

IPv6 LLAs (`fe80::/8`) keep the basic point-to-point role of their IPv4 counterparts, but they also take on a key role in NDP (Neighbor Discovery Protocol) and SLAAC (Stateless Address Autoconfiguration). You can't understand how SLAAC works without understanding them.

For example, when two network ports are connected directly with a cable, each automatically generates an IPv6 LLA, say `fe80::dfc2:d2aa:c86f:171e/64` and `fe80::da8f:9d5b:57e3:c6a6/64`, and each can `ping` the other's LLA. On Linux, `ip -6 route` shows the automatically configured LLA route:

```txt
fe80::/64 dev eth0 proto kernel metric 1024 pref medium
```

An IPv6 LLA is derived from the MAC address by a specific algorithm, EUI-64. For example, if the interface's MAC address is `70:07:12:34:56:78`, the resulting EUI-64 is `7207:12ff:fe34:5678` and the LLA is `fe80:7207:12ff:fe34:5678/64` (the EUI-64 with the `fe80` prefix in front). The figure below shows how it is generated:

![How an IPv6 LLA is generated. Image source: https://www.networkacademy.io/ccna/ipv6/stateless-address-autoconfiguration-slaac](generating-link-local-address-example.png)

As a rule, routers don't forward LLA traffic; LLAs are **only used for point-to-point communication on the link**.

### GUA (Global Unicast Address)

The IPv6 GUA (`2000::/3`) corresponds to the IPv4 notion of a "public IP". In theory it is globally unique and can be used on the public internet. A well-configured network should let every device get an IPv6 GUA, to make the most of IPv6's advantage in P2P communication.

### Private Addresses

`fc00::/7` is defined as the IPv6 private address range. Like `10.0.0.0/8`, `172.16.0.0/12`, and `192.168.0.0/16` in IPv4, it is used for communication within a LAN. Unlike LLAs, these addresses can be forwarded by routers.

Because IPv6 was designed so that every device in the world can get a GUA, private addresses play a much smaller role in IPv6. When giving every device a GUA isn't possible (on some campus networks, for example), assigning IPv6 private addresses on the internal network is an alternative that still gives the devices on it IPv6 access.

### Multicast

IPv6 multicast addresses (`ff00::/8`), like IPv4 multicast addresses (`224.0.0.0/4`), are used for one-to-many communication within a network segment. **Both SLAAC and DHCPv6 rely on multicast**. Common multicast addresses include:

- `ff02::1`: all nodes on the local link;
- `ff02::2`: all routers on the local link.

### NDP (Neighbor Discovery Protocol)

NDP runs on top of ICMPv6 and is similar to ARP in IPv4. It discovers other nodes at the data link layer and their IPv6 addresses, determines the available routes, and maintains reachability information about available paths and other active nodes. **SLAAC is built on NDP**. The message types involved are:

1. RS (Router Solicitation) and RA (Router Advertisement): used to configure IPv6 addresses and routes;
2. NS (Neighbor Solicitation) and NA (Neighbor Advertisement): used to find the MAC addresses of other devices on the link.

## SLAAC (Stateless Address Autoconfiguration)

SLAAC is the IPv6 address allocation method defined in [RFC 4862](https://datatracker.ietf.org/doc/html/rfc4862), and it is also the **recommended method**. In fact, SLAAC is the only IPv6 allocation method Android supports.

What sets SLAAC apart is that it is stateless: it doesn't need a central server to hand out addresses. Let me walk through the process with an example.

Suppose the `lan0` interface on the **router** is connected to the `eth0` interface on the **host**. The LLA of `lan0` is `fe80::1/64`, and the MAC address of `eth0` is `70:07:12:34:56:78`. The router also holds the GUA prefix `2001:db8::/64`, which means the upstream router routes every GUA in this subnet to this router's `wan` interface. SLAAC then proceeds as follows:

1. `eth0` derives the EUI-64 `7207:12ff:fe34:5678` and the LLA `fe80:7207:12ff:fe34:5678/64` from its MAC address.
2. The host performs DAD (Duplicate Address Detection) to make sure the LLA is unique on the local link. DAD has nothing to do with address allocation, so I'll skip it here; look it up if you're interested.
3. The host sends an RS message from the LLA of `eth0`. The RS goes to the multicast address `ff02::2`, which reaches all routers on the local link.
4. The router replies with an RA message to the LLA of `eth0`. The RA carries the prefix `2001:db8::/64`, its lifetime, the MTU, and so on.
5. When the host receives the RA, it combines the prefix with the EUI-64 into `2001:db8::7207:12ff:fe34:5678/64`, assigns that address to `eth0`, and adds the routes:

   ```txt
   2001:db8::/64 dev eth0 proto ra metric 1024 expires 2591993sec pref medium
   default via fe80::1 dev eth0 proto static metric 1024 onlink pref medium
   ```

6. The host performs DAD and sends an NA message to announce the new address to its neighbors on the link.

![The SLAAC process. Image source: https://www.networkacademy.io/ccna/ipv6/stateless-address-autoconfiguration-slaac](ipv6-stateless-address-autoconfiguration.gif)

SLAAC looks great, but it has one **major flaw**: it can't deliver DNS information, so the host has to get its DNS settings some other way (usually DHCPv6). The RA has two flags to deal with this:

- `M` (Managed Address Configuration): address information can be obtained via DHCPv6;
- `O` (Other Configuration): other information (such as DNS) can be obtained via DHCPv6.

The newer [RFC 6106](https://datatracker.ietf.org/doc/html/rfc8106) lets the RA carry DNS information by adding the RDNSS (Recursive DNS Server) and DNSSL (DNS Search List) options. For how well each operating system supports RDNSS, see [Comparison of IPv6 support in operating systems](https://en.wikipedia.org/wiki/Comparison_of_IPv6_support_in_operating_systems). In practice, configuring IPv4 DNS (obtained via DHCPv4) is enough in the vast majority of cases, so the RDNSS extension doesn't matter much.

The problem with the EUI-64-based SLAAC described above is that **the addresses it generates are fixed and predictable**, which raises security and privacy concerns. The SLAAC privacy extensions defined in [RFC 4941](https://datatracker.ietf.org/doc/html/rfc4941) solve this: during SLAAC, the host also generates random addresses that are rotated periodically. The EUI-64 address is kept as well, for incoming connections from outside. With the privacy extensions enabled, the IPv6 addresses on Linux look something like this (from top to bottom: the privacy address, the EUI-64 GUA, and the LLA):

```txt
2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc cake state UP group default qlen 1000
    link/ether 70:07:12:34:56:78 brd ff:ff:ff:ff:ff:ff
    inet6 2001:db8::dead:beef:aaaa:bbbb/64 scope global temporary dynamic
       valid_lft 2591998sec preferred_lft 604798sec
    inet6 2001:db8::7207:12ff:fe34:5678/64 scope global dynamic mngtmpaddr noprefixroute
       valid_lft 2591998sec preferred_lft 604798sec
    inet6 fe80:7207:12ff:fe34:5678/64 scope link
       valid_lft forever preferred_lft forever
```

## DHCPv6

DHCPv6 works much the same way as DHCPv4: the host sends a multicast message to `ff02::1:2` on UDP port 547, and the DHCPv6 server replies with an address, DNS servers, and other information.

Where it differs is that DHCPv6 can run in either stateful or stateless mode; what separates the two is whether the host gets an address from it. When DHCPv6 is paired with SLAAC, the host only needs DNS and similar information from it, so stateless DHCPv6 will do.

## DHCPv6 PD (Prefix Delegation)

PD is a DHCPv6 extension defined in [RFC 3633](https://datatracker.ietf.org/doc/html/rfc3633). It is used to distribute IPv6 prefixes across a network.

With the PD extension enabled, the DHCP server delegates an IPv6 subnet prefix (such as `2001:db8::/56`) to the host and adds routes so that every address in that subnet is routed to the host that requested the prefix. The host can then subdivide the subnet and allocate addresses from it.

A typical use case for DHCPv6 PD is a residential ISP connection. The home gateway router requests an IPv6 prefix from the ISP's DHCP server, then uses SLAAC to hand out addresses from that prefix on the home network.

## Conclusion

This post briefly introduced some of the concepts involved in IPv6 address allocation and explained how SLAAC, DHCPv6, and DHCPv6 PD work. When it comes to simplifying address management, it's fair to say IPv6 hasn't done well: multiple standards coexist and can be combined in different ways, so there's a decent chance a client fails to get IPv6 configured correctly.

In practice, the three IPv6 allocation setups we run into most often are:

- SLAAC only: campus networks (CERNET) generally fall into this category. In practice, I've seen misconfigured hosts on the internal network send out rogue RAs, leaving every host on the whole network with a broken IPv6 configuration. On top of that, a router you plug in yourself can't hand out SLAAC GUAs to the devices behind it in this mode, because routers don't forward the link-local multicast packets that SLAAC relies on (IPv6 bridging or NAT6 can work around this, but I won't go into that here).
- DHCPv6 only: some corporate intranets use this mode because DHCPv6 can be managed centrally. Its biggest problem is that [Android does not support DHCPv6](https://www.nullzero.co.uk/android-does-not-support-dhcpv6-and-google-wont-fix-that/). On other operating systems, though, it runs fairly reliably.
- SLAAC + DHCPv6 PD: this is the most common mode for residential ISP connections. Most home routers are built for it and work out of the box.

## References

- [IPv6 Stateless Address Auto-configuration (SLAAC)](https://www.networkacademy.io/ccna/ipv6/stateless-address-autoconfiguration-slaac)
- [RFC 4862: IPv6 Stateless Address Autoconfiguration](https://datatracker.ietf.org/doc/html/rfc4862)
- [RFC 6106: IPv6 Router Advertisement Options for DNS Configuration](https://datatracker.ietf.org/doc/html/rfc8106)
- [RFC 4914: Privacy Extensions for Stateless Address Autoconfiguration in IPv6](https://datatracker.ietf.org/doc/html/rfc4941)
- [RFC 3633: IPv6 Prefix Options for Dynamic Host Configuration Protocol (DHCP) version 6](https://datatracker.ietf.org/doc/html/rfc3633)
- [Android does not support DHCPv6 and Google 'Won't Fix' that](https://www.nullzero.co.uk/android-does-not-support-dhcpv6-and-google-wont-fix-that/)
- [Comparison of IPv6 support in operating systems](https://en.wikipedia.org/wiki/Comparison_of_IPv6_support_in_operating_systems)
