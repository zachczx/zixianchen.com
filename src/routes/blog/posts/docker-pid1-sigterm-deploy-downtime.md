---
title: 'My API Kept Going Down on Deploy Because a Python Container Ignored SIGTERM'
description: 'Coolify deploys were leaving my API unreachable for up to a minute because of a 30 second health check interval and a Python sidecar running as PID 1 that ignored SIGTERM.'
date: '2026-12-09'
date_updated: ''
category: 'Systems'
tags:
  - Coolify
  - Docker
  - Traefik
  - Python
published: true
slug: docker-pid1-sigterm-deploy-downtime
---

I had Cubby open on my phone right after merging a PR, and every screen errored out for almost a minute before coming back on its own. By the time I checked Grafana, everything was returning 200 with zero 5xxs over the last three hours. After some fiddling around, found out that when the API container is down, Traefik answers those requests itself, so my API metrics never see them.

Thank goodness for Opus guiding me through.

The API logs showed it was unreachable for about 51 seconds on that deploy: 34 seconds with no API running at all, then another 17 seconds where the new API was already up and listening while Traefik still wasn't sending it traffic.

## The problem

So it was two silly things stacked on top of each other found with Opus' help.

First, Coolify doesn't support [rolling updates](https://coolify.io/docs/applications/deployments/rolling-updates) for docker compose apps, so `docker compose up` stops the old container before starting the new one. Totlly didn't know that. In addition to that, my API's health check had `interval: 30s` and no `start_interval`. Traefik won't route to a container until its first health check passes, so even though my Go API starts up in about 3s, it waited there healthily waiting for docker's first 30 second check.

Second, most deploys swapped the API in about 3.6 seconds, while some took 34 seconds. I assumed my Go API was hanging on shutdown until I checked docker's daemon logs:

```sh
sudo journalctl -u docker --no-pager | grep -iE "failed to exit|using the force"
```

```text
level=info msg="Container failed to exit within 30s of signal 15 - using the force" container=...
```

That was happening on every deploy, including the fast ones. So it wasn't Go API, it was the Python OCR in the same compose. Whenever compose happened to stop both containers at the same time, the new API ended up waiting for docker to finish force-killing the OCR container.

The OCR dockerfile ended with `CMD ["python", "app.py"]` running a standard library `ThreadingHTTPServer`. That made Python PID 1 inside the container, and I didn't know that in Linux the kernel drops unhandled signals sent to PID 1. Python handles SIGINT (Ctrl+C), not SIGTERM, so `docker stop` sent SIGTERM, which the kernel ignored it, as a result docker sat there for 30 seconds before sending SIGKILL (exit code 137).

Totally didn't notice it before even though I do recall sometimes API went down for a bit, because the deploys still succeeded.

## The fix

For the health check, my docker version is 27 so it supports `start_interval` to poll faster during `start_period`:

```yaml
healthcheck:
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 120s
  start_interval: 2s
```

For the Python sidecar, add a SIGTERM handler that calls `server.shutdown()` on a separate thread (calling it directly in the signal handler deadlocks the main thread against `serve_forever()`):

```python
import signal
import threading

def main():
    port = int(os.environ.get("OCR_PORT", "8000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)

    def stop(signum, frame):
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    server.serve_forever()
    server.server_close()
```

So with Opus' help, testing `docker stop -t 30` locally dropped shutdown from 32.8s (exit 137) to 1.4s (exit 0). Apparently I can also add `init: true` in compose so docker runs [tini](https://github.com/krallin/tini) as PID 1 to forward signals properly, which I'll probably add too so I don't hit this again on another sidecar.

With both fixes in, deploys should only take the API down for around four to six seconds. Probably alright for a side project! Not worth splitting API out of compose and doing two instances for no downtime.

Next time I add a container to a stack, I'll just time `docker stop` once.
