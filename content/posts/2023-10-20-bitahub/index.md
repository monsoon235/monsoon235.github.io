---
title: "Using an SSH Reverse Tunnel to Log In to BitaHub Containers and Hold GPUs Long-Term"
date: 2023-10-20
slug: 2023-10-20-bitahub
tags:
  - docker
  - ssh
---

## Problem

Every year in the run-up to CVPR, GPUs are in short supply and we have to borrow cards from elsewhere. USTC runs [BitaHub](https://bitahub.ustc.edu.cn/) for on-campus users, but cards there are just as hard to come by before CVPR. Its job-submission model is also very inconvenient: multi-GPU jobs often sit in the queue for a long time, and the way it manages data is downright user-hostile.

I'm the server administrator for my group. To make my own life a bit easier before CVPR, and to avoid a repeat of 2021, when I wore myself out juggling resource allocation before the deadline, I needed to make BitaHub nicer to use:

1. How to hold on to GPUs long-term so we don't have to keep re-queuing (slightly unethical, but we had little choice);
2. How to read data from our own servers conveniently, instead of being forced into BitaHub's user-hostile data management;
3. How to make using BitaHub's GPUs feel as close as possible to using our group's own servers, which lowers the cost of migrating and makes resource scheduling more flexible.

## The Idea

BitaHub jobs run as Docker containers, which means we can set up whatever environment we want inside one, as long as we can find some way to SSH into it.

After some digging, I found that a BitaHub container keeps running, and keeps its GPUs, for as long as its startup command doesn't exit. **BitaHub containers also have network access**, and the BitaHub web page even thoughtfully gives you the SSH private key of the root user in each job's container.

That gives us an opening. Run a tunnel program inside the container so that its port 22 is reachable from outside, and we can log in and hold the resources long-term. And since the container is online, we can also mount the file systems of other on-campus servers directly.

## Solution

The tunnel program I settled on was `ssh`, which can create reverse tunnels:

```shell
ssh -i <key_file> -F none -o "StrictHostKeyChecking no" -o "ServerAliveInterval 15" -v -N -R <port>:localhost:22 jump@<jumpserver>
```

On `jumpserver`, set up a user `jump` that a specific private key is allowed to log in as, then get that private key into the container somehow (you could bake it into the image, but I went with something more convenient: store it in a BitaHub dataset and add that dataset to every job).

The container's startup command is just the command above (the network can be flaky, so you may want to wrap it in a `while true` loop or use `autossh` to reconnect automatically). Once it's running, there is a reverse tunnel on `<port>` of `<jumpserver>`, with `<port>` mapped to port `22` inside the container.

You can set `GatewayPorts yes` in the `sshd_config` on `<jumpserver>` so that the reverse tunnel listens on `0.0.0.0` instead of `127.0.0.1`. Without it, I'd have to create a user on `<jumpserver>` for everyone, or forward each port with `iptables`, which is far too much hassle. Bound to `0.0.0.0`, the tunnel can be reached directly from our existing VPN.

There are plenty of ways to mount a file system. With security and convenience in mind, I went with SSHFS. Exposing NFS directly to the public internet is too dangerous, and setting up NFS user authentication is too much of a chore. The kernel BitaHub runs its containers on doesn't have the `wireguard` kmod loaded, and `/dev/net/tun` isn't mapped into the containers either, so protecting the data with a VPN is out. SSHFS simply reuses the user authentication we already have, and SSH traffic is also more likely to be let through by whatever firewall the data center might have.

Mount SSHFS with the following command:

```shell
sshfs -o reconnect,ServerAliveInterval=15,ServerAliveCountMax=30,ssh_command='ssh -p <dataserver_port> -i <key_file>' <user>@<dataserver>:/path /path
```

## Postscript

TODO
