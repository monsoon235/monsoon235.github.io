---
title: Enabling QUIC in Nginx While Keeping SNI Routing
date: 2023-09-26
slug: 2023-09-26-nginx-quic-with-ssl-preread
tags:
  - nginx
  - quic
  - http3
  - tls
  - sni-routing
---

## Problem

QUIC support [was merged into mainline](https://nginx.org/en/docs/quic.html) in Nginx 1.25.0, so anyone who wants to try it can just use the official `nginx` Docker image, which is very convenient.

The Nginx on my server, however, does [SNI routing](https://nginx.org/en/docs/stream/ngx_stream_ssl_preread_module.html), because the newer generation of TLS-based proxy protocols, such as [Shadow TLS](https://github.com/ihciah/shadow-tls) and [Xray Reality](https://github.com/XTLS/REALITY), need it. Nginx can't handle the TLS layer on behalf of these protocols (unlike earlier ones, which could use gRPC, WebSocket and the like as their transport). For the camouflage to work as well as possible, though, they have to use `443/tcp` (the whitelisted sites they imitate generally serve HTTPS only on `443/tcp` anyway). So `443/tcp` has to be shared.

To make SNI routing and QUIC coexist, all you need is to add `listen 443 quic` to each server in your existing SNI routing configuration. Here's an example.

## Configuration

```nginx
http {
    
    # ...

    server {
        server_name example.com;

        # 443/tcp is already taken by nginx stream, so we can't listen on it again
        # listen 443 ssl http2 reuseport so_keepalive=on;
        # listen [::]:443 ssl http2 reuseport so_keepalive=on;

        # Listen on 443/udp and enable QUIC
        # ref: https://nginx.org/en/docs/http/ngx_http_v3_module.html
        listen 443 quic reuseport;
        listen [::]:443 quic reuseport;

        # Listen on a Unix domain socket for connections passed over from stream; a local port works too
        # Accept proxy_protocol, otherwise every connection in the log shows unix: as its source address
        listen unix:/dev/shm/nginx-example.sock ssl http2 proxy_protocol;
        set_real_ip_from unix:;  # Only override the source address for connections from the Unix domain socket
        real_ip_header proxy_protocol;

        add_header Alt-Svc 'h3=":443"; ma=86400';  # used to advertise the availability of HTTP/3

        # ...
    }

    server {
        server_name foo.example.com;

        # Multiple domains can share 443/udp
        listen 443 quic;
        listen [::]:443 quic;

        listen unix:/dev/shm/nginx-example-foo.sock ssl http2 proxy_protocol;
        set_real_ip_from unix:;
        real_ip_header proxy_protocol;

        add_header Alt-Svc 'h3=":443"; ma=86400';  # used to advertise the availability of HTTP/3

        # ...
    }
}

stream {

    # ...

    # Route by TLS SNI
    map $ssl_preread_server_name $name {
        example.com             unix:/dev/shm/nginx-example.sock;
        foo.example.com         unix:/dev/shm/nginx-example-foo.sock;
        learn.microsoft.com     127.0.0.1:8443;  # for shadow-tls/xray-reality, etc.
        default                 unix:/dev/shm/nginx-default.sock;
    }

    server {
        # Listen on 443/tcp and route by SNI
        listen 443 reuseport so_keepalive=on;
        listen [::]:443 reuseport so_keepalive=on;
        proxy_pass $name;
        ssl_preread on;
        proxy_protocol on;
    }

}
```

## Testing

Mainline `curl`/`wget` don't support QUIC yet, so you can use the `ymuski/curl-http3` Docker image instead:

```shell
$ docker run -it --rm ymuski/curl-http3 curl https://static.monsoon-cs.moe/public/ --http3 -IL

HTTP/3 200
server: nginx/1.25.2
date: Tue, 26 Sep 2023 14:52:29 GMT
content-type: text/html; charset=utf-8
strict-transport-security: max-age=63072000
alt-svc: h3=":443"; ma=86400
```

## References

- [https://nginx.org/en/docs/stream/ngx_stream_ssl_preread_module.html](https://nginx.org/en/docs/stream/ngx_stream_ssl_preread_module.html)
- [https://nginx.org/en/docs/http/ngx_http_v3_module.html](https://nginx.org/en/docs/http/ngx_http_v3_module.html)
