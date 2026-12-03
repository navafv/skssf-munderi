"""Single-host production WSGI settings."""

import os


def bounded_integer(key, default, minimum, maximum):
    value = int(os.getenv(key, str(default)))
    if not minimum <= value <= maximum:
        raise ValueError(f"{key} must be between {minimum} and {maximum}.")
    return value


bind = "127.0.0.1:8000"
workers = bounded_integer("GUNICORN_WORKERS", 2, 1, 8)
worker_class = "sync"
timeout = bounded_integer("GUNICORN_TIMEOUT", 120, 30, 240)
graceful_timeout = 25
umask = 0o077
max_requests = 1500
max_requests_jitter = 150
preload_app = False

# Django performs the explicit loopback proxy check. Do not interpret alternate
# scheme or WSGI forwarding headers inside Gunicorn.
forwarded_allow_ips = ""
secure_scheme_headers = {}
forwarder_headers = []
accesslog = None
errorlog = "-"
loglevel = "info"
