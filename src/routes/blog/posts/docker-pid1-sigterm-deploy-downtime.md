---
title: 'My API Went Down on Every Deploy, and a Python Container Was Holding It Up'
description: 'Coolify deploys of a Docker Compose stack were leaving my API unreachable for up to a minute because of a 30 second health check interval and a Python sidecar running as PID 1 that ignored SIGTERM.'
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

I merge a lot of small pull requests into Cubby, the household app I run for my family. Every merge to `main` runs CI and then deploys to my server through Coolify. One afternoon I happened to have the PWA open on my phone right after a merge, and every screen started erroring out for about a minute before coming back on its own.

By the time I sat down to check, everything looked normal again. Both the site and the API were returning 200, the health endpoint showed the new commit, and my metrics had zero 5xx responses over the last three hours. That threw me off for a bit, though it makes sense once you think about it, because if the API process isn't running it obviously can't record a failed request. Traefik sits in front of it and returns those errors itself, so my API metrics never see any of it.

The setup is fairly simple: a Go API and a small Python OCR service (for reading supermarket receipt photos) in one `docker-compose.yaml`, deployed by Coolify with Traefik routing `api.cubby.day` to the API container. The API sends logs to Grafana Cloud (Loki) over OpenTelemetry, and the web app is a static PWA, so the frontend stays up during a deploy while the API drops out.

## Checking the API logs

The API logs a line when it gets SIGTERM (`server graceful shutdown started`) and another once it starts listening (`server started`). Pulling those for the deploy I'd caught on my phone gave me this timeline (all times SGT):

| Time     | What happened                                            |
| -------- | -------------------------------------------------------- |
| 13:21:58 | Old API receives SIGTERM and stops accepting connections |
| 13:22:32 | New API is listening                                     |
| 13:22:49 | First request from my phone succeeds                     |

So the API was unreachable for about 51 seconds, with 34 seconds where there was no API process running at all, followed by another 17 seconds where the new API was already up and listening while Traefik still wasn't sending it traffic.

## Coolify doesn't do rolling updates for Compose

I'd assumed Coolify brought up the new container first and only stopped the old one once it was ready. It does do that for single Dockerfile or image apps through rolling updates, though [Coolify's docs](https://coolify.io/docs/applications/deployments/rolling-updates) note that rolling updates aren't supported for Docker Compose apps. For a Compose stack, Coolify just runs `docker compose up`, which stops the old container, removes it, and then creates the new one, so there's always going to be some window with nothing running.

Looking through the logs for the rest of the day matched that, since the old API always started shutting down before the new one came up.

## Waiting on the first health check

That still didn't explain the extra 17 seconds after the new API was already listening. In the Compose file, the API service had a health check hitting `/health` and `/health/dashboard`:

```yaml
healthcheck:
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 120s
```

Traefik won't route traffic to a container until its health check passes, and with `interval: 30s`, Docker waits 30 seconds after the container starts before running the first check, no matter how fast the app comes up. My API boots in around three seconds (it runs migrations, does a quick canary query, and starts listening), so it was just sitting there healthy and unreachable while waiting for that timer.

Docker Engine 25 added `start_interval` to control how often the check runs during `start_period`:

```yaml
healthcheck:
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 120s
  start_interval: 2s
```

With that in place, Docker checks every two seconds while the container is starting up, then goes back to every 30 seconds once it's healthy. It does need Docker Engine 25 or newer, and Compose will reject it on older versions, so it's worth checking `docker version` on the server first (mine is on 27).

## Why two of the deploys took 34 seconds

Even after accounting for the health check, 34 seconds with no API running felt way too long. I pulled the same two log lines for all six deploys that day:

| Deploy (SGT) | Old API gets SIGTERM | New API listening | No API for |
| ------------ | -------------------- | ----------------- | ---------- |
| 11:04        | 11:04:00.5           | 11:04:04.2        | 3.6s       |
| 11:27        | 11:26:56.2           | 11:27:30.5        | 34s        |
| 12:06        | 12:06:08.9           | 12:06:12.4        | 3.5s       |
| 12:45        | 12:45:45.2           | 12:45:48.8        | 3.6s       |
| 13:05        | 13:05:22.5           | 13:05:26.1        | 3.6s       |
| 13:21        | 13:21:57.7           | 13:22:32.0        | 34s        |

Four of the six swapped the API in about 3.6 seconds, while two took 34 seconds even though neither one ran a database migration. 34 seconds is suspiciously close to 30 plus 3.6, which looked a lot like something hitting a 30 second stop timeout and getting force-killed.

My first guess was that the Go API was hanging on shutdown, so I went through the shutdown code step by step. Everything in there had its own deadline: 5 seconds to drain HTTP requests, 10 for background workers, 5 to flush logs and metrics, and 5 for the error tracker. Even if all of those timed out back to back, that's still around 25 seconds, under the 30 second limit, so it didn't really add up.

Since Docker logs a line whenever a container fails to stop in time and has to be SIGKILLed, I checked the daemon logs on the server:

```sh
sudo journalctl -u docker --since "2026-12-09 03:20 UTC" --until "2026-12-09 05:30 UTC" --no-pager \
  | grep -iE "failed to exit|using the force|kill"
```

That returned five lines like this:

```
level=info msg="Container failed to exit within 30s of signal 15 - using the force" container=...
```

There was one for every deploy in that window, including the fast ones, which meant the API couldn't be the container getting killed. Lining up the Docker kill timestamps against the API's SIGTERM logs made it obvious:

| Deploy (SGT) | Docker force-kills a container | Old API gets SIGTERM       |
| ------------ | ------------------------------ | -------------------------- |
| 11:27        | 11:27:27.5                     | 11:26:56.2 (31.3s earlier) |
| 12:06        | 12:06:08.5                     | 12:06:08.9 (0.4s later)    |
| 12:45        | 12:45:44.8                     | 12:45:45.2 (0.4s later)    |
| 13:05        | 13:05:22.2                     | 13:05:22.5 (0.3s later)    |
| 13:21        | 13:22:29.1                     | 13:21:57.7 (31.4s earlier) |

On the three fast deploys, Docker killed the container a fraction of a second before the API even received SIGTERM, so that container couldn't have been the API. On the two slow deploys, the kill happened 31.3 seconds after the API's SIGTERM, which is past the 30 second timeout and also doesn't match the API. That left the only other service in the Compose file, the Python OCR container, which had been getting force-killed on every deploy without me noticing.

That also explains why only some deploys felt slow. On the fast ones, Compose stopped the OCR container first and waited out its 30 seconds while the old API kept serving requests, and then swapped the API in 3.5 seconds. On the slow ones, Compose stopped both containers around the same time, and the new API only came up about three seconds after the old OCR container finally got killed. I still don't know why Compose ordered them differently across deploys when the API doesn't declare a dependency on the OCR service, though once the OCR container actually stops when asked it stops mattering.

## Why the Python container ignored SIGTERM

The OCR service's Dockerfile ends with:

```dockerfile
CMD ["python", "app.py"]
```

and `app.py` just runs a standard library HTTP server:

```python
def main():
    port = int(os.environ.get("OCR_PORT", "8000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    log.info("listening on %d", port)
    server.serve_forever()
```

Because each container has its own process namespace, whatever you start with `CMD` becomes PID 1 inside that container (the host's real PID 1 is still systemd). In Linux, PID 1 is normally the init process, so the kernel treats signals sent to it differently and drops any signal from inside the namespace unless the process has explicitly registered a handler for it. Normally SIGTERM just kills a process by default, whereas for PID 1 with no handler, nothing happens. SIGKILL from outside the namespace still goes through, which is why Docker eventually manages to kill it after the timeout.

Python registers a handler for SIGINT (so Ctrl+C raises `KeyboardInterrupt`), while leaving SIGTERM at the default. So whenever `docker stop` sent SIGTERM, the kernel dropped it, Docker waited the full 30 seconds, and then it sent SIGKILL. The container exited with code 137 every time, and because the deploy still went through fine, nothing ever complained.

The Go API never ran into this because it explicitly listens for SIGTERM with `signal.NotifyContext` and shuts down cleanly. It's PID 1 inside its container as well, since the entrypoint script runs the migrator and then uses `exec` to replace itself with the API binary so signals go straight to Go. If the entrypoint hadn't used `exec` (or if a Dockerfile uses shell form `CMD python app.py`, which runs under `/bin/sh -c`), the shell would stay as PID 1 and wouldn't forward signals to its child, causing the same 30 second hang.

## Fixing it

The fix in Python is to add a SIGTERM handler that tells the server to shut down:

```python
import signal
import threading

def main():
    port = int(os.environ.get("OCR_PORT", "8000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)

    def stop(signum, frame):
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    log.info("listening on %d", port)
    server.serve_forever()
    server.server_close()
    log.info("stopped")
```

The separate thread is needed because `server.shutdown()` blocks until `serve_forever()` exits, and Python runs signal handlers on the main thread, which is the same thread blocked inside `serve_forever()`. Calling `shutdown()` directly in the handler deadlocks the main thread against itself, so kicking it off on a daemon thread lets `serve_forever()` wake up and return.

To test it before deploying, I ran `app.py` as PID 1 in the same `python:3.13-slim` base image with stub modules in place of the heavy OCR packages, and timed `docker stop -t 30`:

|        | `docker stop` took | Exit code    |
| ------ | ------------------ | ------------ |
| Before | 32.8s              | 137 (killed) |
| After  | 1.4s               | 0            |

You can also add `init: true` to a service in Compose, which makes Docker run [tini](https://github.com/krallin/tini) as PID 1 with your app as a child process. Tini forwards signals to your app (and reaps zombie processes, which a plain Python server doesn't do), and because your app isn't PID 1 anymore, SIGTERM's default behaviour works again even if you forget a handler. I'd probably use both, keeping the handler for a clean shutdown and adding `init: true` so the next sidecar I throw into the stack doesn't hit the same thing.

Once both fixes are deployed, the API should only be unreachable for roughly four to six seconds per deploy (the 3.6 second container swap, plus up to two seconds waiting for the first health check).

## What about zero downtime?

Four to six seconds per deploy is completely fine for a family app, though I did look into whether it was worth getting it down to zero. In Coolify that would mean pulling the API out of the Compose stack into its own Application so rolling updates work (start the new container, wait for it to pass health checks, then stop the old one), or using something like [docker-rollout](https://github.com/Wowu/docker-rollout) to do the same for one Compose service.

Either option means the old and new API instances run side by side against the same database for a few seconds, and I wrote the API assuming there's only ever one copy running. Going through the codebase turned up a few things that would break:

- **Migrations.** The migrator runs when the new container boots while the old API is still serving traffic, so any migration that drops or renames a column would break the old API during that window. Every migration would have to stay backward compatible with the previous release, expanding first and cleaning up in a later deploy.
- **Duplicate reminders.** The reminder worker sends first and records the send after, so two instances ticking at the same time could both send the same reminder (the other workers claim jobs atomically in the database, so they're fine).
- **Telegram long polling.** Only one consumer can call `getUpdates` at a time, and a second one gets a 409. My poller backs off for a minute when that happens, which means bot button taps could go unanswered.
- **In-process state.** The realtime hub only knows about sockets connected to that process, and logging out only clears the session cache in whichever instance handled the request.

Most of this could be fixed with a Postgres advisory lock so only one instance acts as leader for background workers, plus a CI check to catch destructive migrations. It's doable, just a fair bit of work to shave off four seconds on a household app, so I'm leaving it alone for now.

## Should I rewrite the OCR service in Rust or Go?

My first instinct was that a compiled binary would have avoided this whole thing, though that's not really true. Rust behaves the same way as Python here if it's running as PID 1 without a SIGTERM handler. Go's runtime handles SIGTERM on its own, which is nice, though the actual bug was just missing shutdown handling that any service should have anyway.

The only reason the OCR service is in Python is that the OCR engine itself is a Python package ([RapidOCR](https://github.com/RapidAI/RapidOCR), running PaddleOCR's models on ONNX Runtime), and it actually managed to read supermarket receipt photos that Tesseract couldn't. Most of the real work happens in C++ inside ONNX Runtime and OpenCV anyway, with Python just gluing it together. Rewriting it in Rust would shrink the Docker image (it's about 750 MB right now) and make it start faster, though OCR speed wouldn't change much, and I'd be trading a maintained upstream package for a community port that I'd have to keep working on crumpled receipts myself. The OCR container's startup time also doesn't affect the API, since only receipt uploads wait on it, so it stays in Python for now and I just logged the trade-offs in an issue for later.

## Where that leaves me

The annoying part about this bug is that the OCR container had been getting SIGKILLed on every deploy for nine days and nothing surfaced it, because the deploys succeeded and the API's own metrics can't report errors when the API isn't running. If I actually want to catch deploy blips in future, I have to look at Traefik or an external probe instead of the API dashboard.

Checking `journalctl -u docker | grep "failed to exit"` once in a while, or just timing `docker stop` when adding a new container to a stack, takes a minute and catches PID 1 signal issues right away instead of finding out nine days later. And for anything behind Traefik on Compose, setting `start_interval` on the health check stops a healthy container from sitting around for 30 seconds waiting for its first check.
