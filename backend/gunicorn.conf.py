"""Render Web Service WSGI configuration."""

import os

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
forwarder_headers = ""
accesslog = None
errorlog = "-"


