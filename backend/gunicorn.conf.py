"""Render Web Service WSGI configuration."""

import os
from pathlib import Path

bind = f"0.0.0.0:{os.getenv('PORT', '10000')}"
workers = 1
worker_class = "sync"
timeout = 120
graceful_timeout = 25
umask = 0o077
max_requests = 1500
max_requests_jitter = 150

# Django handles the documented Render scheme header. Gunicorn trusts no
# header for schemes or WSGI metadata. Access logging is disabled.
forwarded_allow_ips = ""
secure_scheme_headers = {}
forwarder_headers = []
accesslog = None
errorlog = "-"


def on_starting(server):
    # Check the Linux mount table so a bind mount on the same device also counts.
    # A writable directory on the image filesystem is not a persistent disk.
    mount = Path("/var/data")
    mounted = any(line.split()[4] == str(mount) for line in Path("/proc/self/mountinfo").read_text().splitlines())
    if not mounted or not os.access(mount, os.W_OK | os.X_OK):
        raise RuntimeError("Attach a writable Render persistent disk at /var/data before starting the portal.")
