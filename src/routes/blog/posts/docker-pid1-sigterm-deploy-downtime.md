---
title: 'My API Went Down for a Minute on Every Deploy, and a Python Container Was Holding It Up'
description: 'Coolify deploys of a Docker Compose app left my API unreachable for up to a minute. Two causes: a 30 second health check interval, and a Python sidecar running as PID 1 that ignored SIGTERM.'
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

## The App Errored Out for a Minute, Then Came Back

I merge a lot of small pull requests into Cubby, the household app I run for my family. Each merge to main runs CI and then deploys to my server through Coolify. One afternoon I had the PWA open on my phone right after a merge, and every screen errored out for about a minute before everything came back on its own.

By the time I looked, there was nothing to see. The site and the API both answered 200, the health endpoint reported the new commit, and my metrics showed zero 5xx responses for the last three hours. That last part fooled me for a moment, but it makes sense in hindsight. When the API process isn't running, it can't record a failed request either. Traefik, the reverse proxy in front of it, answers those requests, and my API metrics never see them.

For context, the setup looks like this:

- A Go API and a small Python OCR service (it reads supermarket receipt photos) in one `docker-compose.yaml`.
- Coolify builds and deploys the Compose stack, with Traefik routing `api.cubby.day` to the API container.
- The API ships logs to Grafana Cloud (Loki) over OpenTelemetry.
- The web app is a static PWA, so it stays up during a deploy. Only the API goes away.

## Reading the Timeline from the API's Own Logs

The API logs a line when it gets SIGTERM ("server graceful shutdown started") and another when it starts listening ("server started"). Lining those up for the deploy I'd noticed gave me this (all times SGT):

| Time     | What happened                                            |
| -------- | -------------------------------------------------------- |
| 13:21:58 | Old API receives SIGTERM and stops accepting connections |
| 13:22:32 | New API is listening                                     |
| 13:22:49 | First request from my phone succeeds                     |

So the API was unreachable for about 51 seconds, in two pieces: 34 seconds with no API process at all, then 17 more seconds where the new API was ready but nobody was sending it traffic.

## Gap 1: Coolify Stops the Old Container Before Starting the New One

I'd assumed Coolify starts the new container and then retires the old one. It does that for a single Dockerfile or image app, through its rolling updates feature, but [Coolify's docs](https://coolify.io/docs/applications/deployments/rolling-updates) say rolling updates aren't supported for Docker Compose apps. For Compose, Coolify runs `docker compose up`, and Compose replaces a changed service by stopping the old container, removing it, then creating the new one. There's always a window with nothing running.

The logs confirmed it. On every deploy that day, the old API started shutting down before the new one started listening, never the other way round.

## Gap 2: Traefik Waits for the First Health Check

The API's Compose service has a health check that hits `/health` and `/health/dashboard`:

```yaml
healthcheck:
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 120s
```

Traefik only routes to a container once its health check has passed. With `interval: 30s`, Docker runs the first check 30 seconds after the container starts, however quickly the API is actually ready. My API boots in about three seconds (it runs migrations, a quick canary query, then listens), so it spent most of that interval healthy and unreachable.

Docker Engine 25 added `start_interval`, which sets how often the check runs during `start_period`:

```yaml
healthcheck:
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 120s
  start_interval: 2s
```

Now the check runs every two seconds while the container starts, and drops back to every 30 seconds once it's healthy. One caveat: `start_interval` needs Docker Engine 25 or later, and Compose refuses it on an older engine, so check `docker version` on the server first. Mine runs 27.

## Gap 3: Why Did Some Deploys Take 34 Seconds?

This is the part I found most interesting. I pulled the same two log lines for all six deploys that day:

| Deploy (SGT) | Old API gets SIGTERM | New API listening | No API for |
| ------------ | -------------------- | ----------------- | ---------- |
| 11:04        | 11:04:00.5           | 11:04:04.2        | 3.6s       |
| 11:27        | 11:26:56.2           | 11:27:30.5        | 34s        |
| 12:06        | 12:06:08.9           | 12:06:12.4        | 3.5s       |
| 12:45        | 12:45:45.2           | 12:45:48.8        | 3.6s       |
| 13:05        | 13:05:22.5           | 13:05:26.1        | 3.6s       |
| 13:21        | 13:21:57.7           | 13:22:32.0        | 34s        |

Most deploys swapped the API in about 3.6 seconds. Two took 34 seconds, and neither of them ran a database migration. And 34 is suspiciously close to 30 plus 3.6, which is what you'd get if something waited out a 30 second stop timeout and got killed.

So I assumed the Go API was hanging on shutdown, and went through its shutdown code step by step. Every step had its own deadline: 5 seconds to drain HTTP requests, 10 for background workers, 5 to flush logs and metrics, and 5 for the error tracker. Even the worst case added up to about 25 seconds, under the limit. Nothing in there could explain a forced kill.

Docker keeps its own record, though. When a container doesn't exit within its stop timeout, the Docker daemon logs it before sending SIGKILL. So I ran this on the server:

```sh
sudo journalctl -u docker --since "2026-12-09 03:20 UTC" --until "2026-12-09 05:30 UTC" --no-pager \
  | grep -iE "failed to exit|using the force|kill"
```

and got five lines like this:

```
level=info msg="Container failed to exit within 30s of signal 15 - using the force" container=...
```

One per deploy, the fast deploys included. That ruled out the API as the culprit, because the API was clearly fine on the fast deploys. Matching the kill times against the API's own SIGTERM times showed who it was:

| Deploy (SGT) | Docker force-kills a container | Old API gets SIGTERM       |
| ------------ | ------------------------------ | -------------------------- |
| 11:27        | 11:27:27.5                     | 11:26:56.2 (31.3s earlier) |
| 12:06        | 12:06:08.5                     | 12:06:08.9 (0.4s later)    |
| 12:45        | 12:45:44.8                     | 12:45:45.2 (0.4s later)    |
| 13:05        | 13:05:22.2                     | 13:05:22.5 (0.3s later)    |
| 13:21        | 13:22:29.1                     | 13:21:57.7 (31.4s earlier) |

On the three fast deploys, the kill came a fraction of a second _before_ the API even got its SIGTERM, so the killed container can't have been the API. On the two slow ones, the kill came 31.3 seconds after the API's SIGTERM, which is longer than the 30 second timeout. If Docker had been killing the API, the gap would have been under 30 seconds. So the killed container was the other service in the stack, the Python OCR service, and it was being force-killed on every single deploy.

The ordering explains the rest. On the fast deploys, Compose stopped the OCR service first, waited out its 30 seconds while the old API kept serving, then swapped the API in 3.5 seconds. On the slow deploys, Compose stopped the API and the OCR service at about the same time, and the new API only came up about three seconds after the old OCR container was killed. I haven't worked out exactly why Compose sequenced it that way, since the API doesn't declare a dependency on the OCR service. But once the OCR service stops promptly, the question goes away.

## Why the Python Service Ignored SIGTERM

The OCR service's Dockerfile ends with:

```dockerfile
CMD ["python", "app.py"]
```

and `app.py` is a plain standard library HTTP server:

```python
def main():
    port = int(os.environ.get("OCR_PORT", "8000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    log.info("listening on %d", port)
    server.serve_forever()
```

Turns out that's enough to make it unkillable by `docker stop`. Each container gets its own process namespace, and whatever the container runs becomes process 1 inside it. Python is PID 1 inside the OCR container (just inside that container, while the server's real PID 1 stays systemd).

PID 1 is special in Linux. It's normally the init process, and the kernel protects it: a signal sent to PID 1 from inside its namespace is dropped unless the process has installed a handler for that signal. For any other process, SIGTERM's default action is to terminate it. For PID 1 with no handler, it does nothing at all. SIGKILL from outside the namespace still works, which is why Docker's fallback kill succeeds.

Python installs a handler for SIGINT (that's how Ctrl+C becomes `KeyboardInterrupt`), but it leaves SIGTERM at the default. So `docker stop` sent SIGTERM, the kernel dropped it, and Docker sat there for the full 30 seconds before sending SIGKILL. The container exited with code 137 every time, and since every deploy still succeeded, nothing ever flagged it.

The Go API never had this problem, because it listens for SIGTERM explicitly with `signal.NotifyContext` and runs its own shutdown. It's PID 1 in its own container too: the entrypoint script runs the migrator, then uses `exec` to replace itself with the API binary, so the API inherits PID 1 and receives signals directly. If the entrypoint had launched the binary without `exec`, the shell would be PID 1, and the shell doesn't forward signals to its child, so the API would have had the same 30 second wait. The same trap applies to a shell form `CMD python app.py`, which runs under `/bin/sh -c`.

## The Fix

Install a SIGTERM handler that shuts the server down:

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

The extra thread is there because `server.shutdown()` blocks until `serve_forever()` returns. Python runs signal handlers on the main thread, which is the same thread sitting inside `serve_forever()`. Calling `shutdown()` directly from the handler would make the main thread wait for itself, forever. Handing it to another thread lets `serve_forever()` notice the request and return.

To check it, I ran `app.py` as PID 1 in the same `python:3.13-slim` base image, with stub modules standing in for the heavy OCR libraries, and timed `docker stop -t 30`:

|        | `docker stop` took | Exit code    |
| ------ | ------------------ | ------------ |
| Before | 32.8s              | 137 (killed) |
| After  | 1.4s               | 0            |

There's also a belt-and-braces option that doesn't depend on the application at all. `init: true` on a Compose service makes Docker run a tiny init process ([tini](https://github.com/krallin/tini)) as PID 1, with your program as its child. Tini forwards signals to your program, and since your program is no longer PID 1, SIGTERM's default action applies again and it exits even without a handler. Tini also reaps zombie processes, which a Python server never does. I'd use both: the handler for a clean shutdown, and `init: true` so the next sidecar someone adds can't quietly reintroduce the problem.

With both fixes in, a deploy should leave the API unreachable for roughly four to six seconds: the 3.6 second swap, plus up to two seconds for the first health check.

## What About Zero Downtime?

Four to six seconds per deploy is fine for a family app, but I did look at getting it to zero. In Coolify that means moving the API out of the Compose stack into its own Application, so rolling updates apply: Coolify starts the new container, waits until it's healthy, and only then stops the old one. The alternative is [docker-rollout](https://github.com/Wowu/docker-rollout), a Docker CLI plugin that does the same for one Compose service.

Either way, the old and new API run side by side for a few seconds against the same database, and my API was written assuming exactly one instance. Going through it turned up a handful of things that would break:

- **Migrations would run under the old code.** The migrator runs when the new container starts, while the old API is still serving. Any migration that drops or renames a column breaks the old API for that window, so every migration would have to be backward compatible with the previous release (expand first, contract in a later deploy).
- **Some reminders could be sent twice.** The reminder worker sends first and records the send afterwards, so two instances ticking at the same moment would both send. Other workers claim their work atomically in the database and are fine.
- **Telegram long polling allows one consumer.** A second `getUpdates` caller gets a 409, and my poller backs off for a minute after that, so bot button taps could go unanswered.
- **In-process state doesn't cross instances.** The realtime hub only reaches sockets connected to the same process, and a logout only clears the session cache of the instance that handled it.

The fix for most of these is a leader lock (a Postgres advisory lock that only one instance holds, so only that instance runs background workers), plus a CI guard for destructive migrations. It's doable, but it's real work to save four seconds, so I'm parking it.

## Should the OCR Service Be Rewritten in Rust or Go?

My first reaction was that a compiled binary would have avoided all this. It wouldn't have, really. Rust has the same behaviour as Python here: as PID 1 with no SIGTERM handler, the signal is dropped. Go's runtime handles SIGTERM itself, but that's a property of Go, and the actual bug was a missing piece of shutdown code that any language needs.

The Python service exists because the OCR engine is a Python package ([RapidOCR](https://github.com/RapidAI/RapidOCR), running PaddleOCR's models on ONNX Runtime), and it read receipt photos that Tesseract couldn't. The heavy lifting happens in C++ inside ONNX Runtime and OpenCV, with Python as glue. A Rust port would shrink the image (about 750 MB today) and start faster, but reading speed would barely change, and I'd be swapping a maintained upstream for a community port that I'd have to keep accurate on crumpled receipts myself. The service's startup time also doesn't affect the API at all, since only receipt reading waits for it. So for now it stays Python, and I wrote up the trade-offs in an issue for later.

## What I'm Taking Away

- **Your API metrics can't see your API being down.** When the process is gone, the proxy answers, so check the proxy or an external probe for deploy blips.
- **Docker logs forced kills.** `journalctl -u docker | grep "failed to exit"` tells you which containers are being SIGKILLed on stop. Mine had been doing it on every deploy for nine days without anyone noticing.
- **Every container needs to stop when asked.** If your app is PID 1, it needs a SIGTERM handler, or the container needs `init: true`. Use exec form `CMD`, and `exec` at the end of entrypoint scripts.
- **Time `docker stop` once when you add a service.** It takes a minute and catches this immediately.
- **Health check intervals affect deploys too.** A 30 second interval with no `start_interval` means up to 30 seconds of a healthy container receiving no traffic.
- **Compose on Coolify is stop-then-start.** If you need zero downtime, deploy the service as its own Application, and make sure it can safely run as two copies for a few seconds.
