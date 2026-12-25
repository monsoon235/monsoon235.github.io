---
title: Building a WireGuard VPN for a Machine Learning Server Cluster
date: 2024-01-29
slug: 2024-01-29-wg-for-cluster
tags:
  - linux
  - network
  - wireguard
  - vpn
math: true
---

## Motivation

A machine learning cluster needs a secure way to expose services to its users and to connect servers to each other across the public internet. That calls for a VPN.

There are a few things to consider when deploying one:

1. Network topology: pick a topology that keeps latency as low as possible;
2. User management: adding, removing and authorizing users should be easy;
3. Ease of use and maintenance.

## Design

### Network Topology

Topology determines latency.

The lowest-latency option is obviously a full mesh, where every pair of peers has a direct P2P connection. But managing this topology has $\mathcal{O}(n^2)$ complexity, every new peer means editing the configuration files of all the others, and the problems NAT brings have to be solved too, so it really has to be managed with some kind of automation software. I tried [Netmaker](https://www.netmaker.io/) and [Headscale](https://headscale.net/), but neither seemed able to cope with the **complex network environment** on campus, such as the symmetric NAT used by all sorts of enterprise-grade routers, and **the chance of actually establishing a P2P connection was very low**.

In the end I went with a **topology that combines full mesh and hub-and-spoke**. The number of servers and their IPs rarely change, so configuring a full mesh among the servers by hand is feasible. Alongside it, a gateway server acts as the hub that users connect to, and it's the only machine they need a connection with. Most users are actually on campus when they use the VPN, so connecting to an on-campus gateway server and relaying traffic through it doesn't add much latency. This design balances latency against management complexity, and adding, removing and authorizing users only has to happen on the gateway server.

![Network Topology](topo.png)

### Protocol Choice

The popular choices, OpenVPN and IPsec, are both perfectly good, but the newer WireGuard is unmatched when it comes to simple configuration. On the server side, a few lines of configuration are enough to define a peer and its routes. On the user side, WireGuard authenticates with key pairs, so a single configuration file is all it takes to join the VPN, with no extra password to remember and no login step.

### Management Approach

For predictability and stability, I chose to configure everything by hand. Once the full mesh among the servers is set up, it rarely needs to change. User management is handled by a script: to add a new user, it generates a key pair and assigns an IP, adds the public key and routing information to the gateway server's peer list, then generates a configuration file containing the private key and the assigned IP and sends it to the user.

Example peer configuration for a user on the gateway server:

```ini
[Peer]
PublicKey = <redacted>
AllowedIPs = 10.1.x.y/32
AllowedIPs = fd01::x:y/128
PersistentKeepalive = 25
```

Example of the configuration file a user connects with:

```ini
[Interface]
PrivateKey = <redacted>
Address = 10.1.x.y/16
Address = fd01::x:y/64

[Peer]
PublicKey = <redacted>
AllowedIPs = 10.1.0.0/16  # route all VPN traffic to gateway server
AllowedIPs = fd01::/64
Endpoint = wg.ustcaigroup.xyz:51820  # gateway server is dual stack
# Endpoint = wg.ustcaigroup.xyz:51820  # IPv4
# Endpoint = wg.ustcaigroup.xyz:51820  # IPv6
PersistentKeepalive = 25
```
