---
title: NFS Performance Tuning
date: 2024-02-16
lastmod: 2024-02-17
slug: 2024-02-16-nfs-tuning
tags:
  - linux
  - nfs
  - losf
---

## Introduction

This is an NFS performance tuning guide for 10 Gbps networks in production, distilled from my own practice, with a particular focus on reading and writing **Lots of Small Files** (LOSF).

## Tuning

### Hardware

On the network hardware side, both **bandwidth** and **latency** matter.

Good NFS performance requires a high-bandwidth network. 10 Gbps is the baseline for production; whether to go further with InfiniBand or RoCE depends on your needs and your budget.

For **Lots of Small Files** (LOSF) workloads, **latency matters more than bandwidth**. Many tuning guides miss this and look only at sequential throughput, and even those that do test 4K random I/O use the **wrong testing method** (the right one is below).

Latency matters because when a program's access to small files is **intrinsically serialized**, **latency sets the ceiling on serialized IOPS**. At 0.1 ms that ceiling is 10k IOPS; at 1 ms it is 1k.

This kind of access is everywhere. Put a home directory on NFS and both oh-my-zsh startup and Python package imports are serialized this way. At 1 ms of network latency they become unbearably slow (`import torch` alone takes more than 30s).

A decent enterprise-grade switch and a properly planned network topology keep latency as low as it can go. The quality of optical transceivers and optical-to-copper modules matters too, sometimes enormously: the Zhongke Guangdian (中科光电) optical-to-copper module I started with added 0.1 ms of latency and cost me two thirds of my IOPS.

RDMA should cut latency in theory, but in my own tests serialized IOPS over 10 Gbps Ethernet and over 100 Gbps InfiniBand came out close enough that plain Ethernet is fine when the budget is tight.

TODO: jumbo frames

### Linux Kernel

The kernel's network parameters need some tuning for a high-speed network:

```ini
# Ref: https://gist.github.com/mizanRahman/40ba603759bfb5153189ccdc9dbbd1e4

# Disable TCP slow start on idle connections
net.ipv4.tcp_slow_start_after_idle = 0

# Increase Linux autotuning TCP buffer limits
# Set max to 16MB for 1GE and 32M (33554432) or 54M (56623104) for 10GE
# Don't set tcp_mem itself! Let the kernel scale it based on RAM.
net.core.rmem_max = 56623104
net.core.wmem_max = 56623104
net.core.rmem_default = 56623104
net.core.wmem_default = 56623104
net.core.optmem_max = 40960
net.ipv4.tcp_rmem = 4096 87380 56623104
net.ipv4.tcp_wmem = 4096 65536 56623104

# TCP Congestion Control
net.ipv4.tcp_congestion_control = bbr
net.core.default_qdisc = cake
```

Apply these settings on both the server and the client. Writing them into `/etc/sysctl.conf` makes them persistent.

### Server Side

The NFS server's thread count can be set generously; a higher count helps when the server is under heavy load. I just set it to the number of hardware threads on the machine. Modify `/etc/nfs.conf`:

```ini
[nfsd]
threads=128
```

The following NFS server options are worth adjusting:

- `async`: treat synchronous I/O as asynchronous. For workloads dominated by synchronous reads and writes this is a big win, but a server crash can lose data, so avoid it when data integrity is critical;
- `no_subtree_check`: barely affects performance, but in some cases it improves reliability, at the cost of a slight security risk. See [1].

### Client Side

Use the latest NFSv4.2 unless you have a specific reason not to. NFSv3 over UDP can corrupt data on high-speed links because of problems with UDP packet sequence numbers; see [2].

The following NFS client options are worth adjusting:

- `proto=rdma`: set this when the network supports RDMA;
- `nocto`: turns off close-to-open cache consistency. By default NFS writes every change back to the server when a file is closed. Avoid this option if you need strong file consistency across several clients;
- `ac`: enables attribute caching, so the client caches file attributes. Again, avoid it on clusters that need strong data consistency;
- `fsc`: caches data locally with FS-Cache. You also need to [configure cachefilesd](https://github.com/jnsnow/cachefilesd). Oddly, I never saw any data actually cached locally in my tests; that needs more digging;
- `nconnect=16`: opens 16 TCP connections between the NFS client and the server. By default the client opens only one and multiplexes every RPC over it, which in some cases caps sequential throughput. Raising `nconnect` (16 is the maximum) fixes that.

In particular, `noatime` / `relatime` have no effect on NFS [3]: the client always caches atime updates.

Some guides recommend changing `rsize` and `wsize`. Under NFSv4.2 both are already negotiated to the maximum of `1048576`, so there is nothing to change by hand; just check that the negotiation came out right.

According to [4], `sunrpc.tcp_max_slot_table_entries` can affect performance and is worth raising from its default of `2`. In my tests, NFS would sometimes hang under a sustained small-file access workload on the order of tens of millions; raising this parameter fixed it. Set it in `/etc/modprobe.d/sunrpc.conf`:

```ini
options sunrpc tcp_slot_table_entries=16384
```

Sometimes I hit a problem where `nfsd` burns a lot of CPU and performance drops sharply, with a large number of `delegreturn` RPC calls showing up at the same time. According to [5], disabling `fs.leases-enable` fixes it. Set it in `/etc/sysctl.conf`:

```ini
fs.leases-enable = 0
```

After `nfsd` restarts for whatever reason, there is a 90s grace period for lock recovery by default, and during it `nfsd` rejects every `open` request. The kernel log shows:

```txt
[1073511.138061] NFSD: starting 90-second grace period (net f0000000)
```

In practice I found this period can be shortened quite a bit, which softens the hit from an `nfsd` restart. Set it in `/etc/default/nfs-kernel-server`:

```bash
# Options for rpc.svcgssd.
RPCSVCGSSDOPTS="--lease-time 10 --grace-time 10"
```

## Testing

TODO

## Conclusion

TODO

## References

[1] https://man.archlinux.org/man/exports.5.en#no_subtree_check

[2] https://man.archlinux.org/man/nfs.5.en#Using_NFS_over_UDP_on_high-speed_links

[3] https://man.archlinux.org/man/nfs.5.en#File_timestamp_maintenance

[4] https://learn.microsoft.com/en-us/azure/azure-netapp-files/performance-linux-concurrency-session-slots

[5] https://docs.gitlab.com/ee/administration/nfs.html#disable-nfs-server-delegation
