import os
import re
from ipaddress import ip_address
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
environment_file = os.getenv("DJANGO_ENV_FILE")
if environment_file:
    path = Path(environment_file)
    if not path.is_absolute() or not path.is_file():
        raise ImproperlyConfigured("DJANGO_ENV_FILE must point to an existing absolute file path.")
    load_dotenv(path, interpolate=False)
else:
    load_dotenv(BASE_DIR.parent / ".env", interpolate=False)


def env_list(name, default=""):
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


def env_bool(name, default=False):
    value = os.getenv(name, str(default)).lower()
    if value not in {"true", "false"}:
        raise ImproperlyConfigured(f"{name} must be true or false.")
    return value == "true"


def env_int(name, default, minimum, maximum):
    try:
        value = int(os.getenv(name, str(default)))
    except ValueError as error:
        raise ImproperlyConfigured(f"{name} must be an integer.") from error
    if not minimum <= value <= maximum:
        raise ImproperlyConfigured(f"{name} must be between {minimum} and {maximum}.")
    return value


ENVIRONMENT = os.getenv("DJANGO_ENV", "production")
if ENVIRONMENT not in {"development", "production"}:
    raise ImproperlyConfigured("DJANGO_ENV must be development or production.")

DEBUG = ENVIRONMENT == "development"
RENDER_WEB = os.getenv("RENDER") == "true" and os.getenv("RENDER_SERVICE_TYPE") == "web"
if RENDER_WEB and DEBUG:
    raise ImproperlyConfigured("Render Web Services must use DJANGO_ENV=production.")
DEVELOPMENT_KEY = "django-insecure-skssf-local-development-only"
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "").strip()
if DEBUG:
    SECRET_KEY = SECRET_KEY or DEVELOPMENT_KEY
elif (
    len(SECRET_KEY) < 50
    or len(set(SECRET_KEY)) < 5
    or SECRET_KEY.startswith("django-insecure-")
):
    raise ImproperlyConfigured("Set a strong, unique DJANGO_SECRET_KEY for production.")


def valid_host(host):
    bracketed = host.startswith("[") and host.endswith("]")
    literal = host[1:-1] if bracketed else host
    try:
        address = ip_address(literal)
        return bracketed == (address.version == 6)
    except ValueError:
        pass
    return len(host) <= 253 and all(
        re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", label)
        for label in host.split(".")
    )


def absolute_path(name, default):
    value = os.getenv(name, "").strip()
    path = Path(value) if value else default
    if not path.is_absolute():
        raise ImproperlyConfigured(f"{name} must be an absolute directory path.")
    resolved = path.resolve()
    if resolved == Path(resolved.anchor) or (resolved.exists() and not resolved.is_dir()):
        raise ImproperlyConfigured(f"{name} must point to a dedicated directory.")
    return resolved


APP_DOMAIN = os.getenv("DJANGO_APP_DOMAIN", "").strip().lower()
if APP_DOMAIN and (not valid_host(APP_DOMAIN) or APP_DOMAIN == "portal.example.invalid"):
    raise ImproperlyConfigured("Set DJANGO_APP_DOMAIN to the portal hostname.")
LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"]
default_hosts = ",".join(LOCAL_HOSTS) if DEBUG else APP_DOMAIN
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", default_hosts)
if RENDER_WEB and (render_hostname := os.getenv("RENDER_EXTERNAL_HOSTNAME", "").strip()):
    ALLOWED_HOSTS = list(dict.fromkeys([*ALLOWED_HOSTS, render_hostname]))
if not ALLOWED_HOSTS or any(not valid_host(host) for host in ALLOWED_HOSTS):
    raise ImproperlyConfigured("Configure explicit hostnames in DJANGO_ALLOWED_HOSTS.")
if DEBUG and any(host not in LOCAL_HOSTS for host in ALLOWED_HOSTS):
    raise ImproperlyConfigured("Development ALLOWED_HOSTS must be loopback hosts.")
if APP_DOMAIN and APP_DOMAIN not in {host.lower() for host in ALLOWED_HOSTS}:
    raise ImproperlyConfigured("Include DJANGO_APP_DOMAIN in DJANGO_ALLOWED_HOSTS.")

CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS")
for origin in CSRF_TRUSTED_ORIGINS:
    try:
        parsed = urlsplit(origin)
        port = parsed.port
        hostname = parsed.hostname or ""
        origin_host = f"[{hostname}]" if ":" in hostname else hostname
        origin_address = origin_host if port is None else f"{origin_host}:{port}"
        if (parsed.scheme not in ({"http", "https"} if DEBUG else {"https"}) or not valid_host(origin_host)
                or parsed.netloc.lower() != origin_address or port == 0
                or origin != f"{parsed.scheme}://{parsed.netloc}"):
            raise ValueError
    except ValueError as error:
        raise ImproperlyConfigured("Use exact HTTPS origins without paths in DJANGO_CSRF_TRUSTED_ORIGINS.") from error

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "accounts.apps.AccountsConfig",
    "organizations.apps.OrganizationsConfig",
    "committees.apps.CommitteesConfig",
    "activity_config.apps.ActivityConfigApp",
    "zone_events.apps.ZoneEventsConfig",
    "activities.apps.ActivitiesConfig",
    "reviews",
    "portal_updates",
]

MIDDLEWARE = [
    "config.http.ProxyHeaders",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "accounts.security.PortalSecurityMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

def postgres_url(value):
    try:
        url = urlsplit(value)
        query = parse_qsl(url.query, keep_blank_values=True, strict_parsing=True)
        options = dict(query)
        database = unquote(url.path.removeprefix("/"), errors="strict")
        host, port = url.hostname, url.port or 5432
        user = unquote(url.username or "", errors="strict")
        password = unquote(url.password or "", errors="strict")
        sslmode = options.get("sslmode", "require")
        channel_binding = options.get("channel_binding", "require")
        if (url.scheme not in {"postgresql", "postgres"} or not host or not valid_host(host)
                or url.fragment or len(query) != len(options) or set(options) - {"sslmode", "channel_binding"}
                or not database or "/" in database or not user or not password or url.port == 0
                or sslmode not in {"require", "verify-ca", "verify-full"} or channel_binding not in {"prefer", "require"}):
            raise ValueError
    except ValueError:
        raise ImproperlyConfigured("Use a valid TLS PostgreSQL DATABASE_URL with a host, database, role and password.") from None

    pooled = host.split(".", 1)[0].endswith("-pooler")
    connection = {
        "NAME": database, "USER": user, "PASSWORD": password, "HOST": host, "PORT": port,
        "OPTIONS": {"sslmode": sslmode, "channel_binding": channel_binding, "connect_timeout": 10},
        "DISABLE_SERVER_SIDE_CURSORS": pooled,
    }
    if pooled:
        connection["OPTIONS"]["prepare_threshold"] = None
    return connection


database_url = os.getenv("DATABASE_URL", "").strip()
if database_url:
    postgres = postgres_url(database_url)
else:
    if RENDER_WEB:
        raise ImproperlyConfigured("Set DATABASE_URL to the Neon PostgreSQL connection URL.")
    password = os.getenv("POSTGRES_PASSWORD", "")
    if not DEBUG and (not password.strip() or password == "CHANGE_ME"):
        raise ImproperlyConfigured("Set POSTGRES_PASSWORD for production.")
    database = os.getenv("POSTGRES_DB", "skssf_munderi")
    user = os.getenv("POSTGRES_USER", "skssf_munderi")
    if not database.strip() or not user.strip():
        raise ImproperlyConfigured("Set a PostgreSQL database name and role.")
    postgres = {
        "NAME": database, "USER": user, "PASSWORD": password,
        "HOST": os.getenv("POSTGRES_HOST", "127.0.0.1"),
        "PORT": env_int("POSTGRES_PORT", 5432, 1, 65535),
    }

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        **postgres,
        "CONN_MAX_AGE": env_int("DJANGO_DB_CONN_MAX_AGE", 0 if database_url or DEBUG else 60, 0, 300),
        "CONN_HEALTH_CHECKS": not DEBUG,
    }
}

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "accounts.security.PortalSessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["accounts.permissions.PortalAccess"],
    "EXCEPTION_HANDLER": "config.http.portal_exception_handler",
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}

LANGUAGE_CODE = "en"
TIME_ZONE = os.getenv("DJANGO_ZONE_TIMEZONE", "Asia/Kolkata").strip()
try:
    ZoneInfo(TIME_ZONE)
except (ZoneInfoNotFoundError, ValueError) as error:
    raise ImproperlyConfigured("Set DJANGO_ZONE_TIMEZONE to an installed IANA timezone.") from error
USE_I18N = True
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

PORTAL_UPLOAD_MAX_BYTES = env_int("DJANGO_PORTAL_UPLOAD_MAX_BYTES", 2_097_152, 65_536, 2_097_152)
DATA_UPLOAD_MAX_MEMORY_SIZE = env_int("DJANGO_REQUEST_MEMORY_BYTES", 2_621_440, 65_536, 3_145_728)
LOGIN_ATTEMPT_WINDOW = env_int("DJANGO_LOGIN_WINDOW_SECONDS", 900, 60, 3600)
LOGIN_NETWORK_LIMIT = env_int("DJANGO_LOGIN_NETWORK_LIMIT", 50, 5, 500)
LOGIN_ACCOUNT_LIMIT = env_int("DJANGO_LOGIN_ACCOUNT_LIMIT", 8, 1, 50)
PASSWORD_CHECK_LIMIT = env_int("DJANGO_PASSWORD_CHECK_LIMIT", 10, 1, 50)
DATA_UPLOAD_MAX_NUMBER_FIELDS = 500
DATA_UPLOAD_MAX_NUMBER_FILES = 8

STATIC_URL = "/static/"
STATIC_ROOT = absolute_path("DJANGO_STATIC_ROOT", BASE_DIR / "staticfiles")
MEDIA_URL = "/media/"
upload_root = Path("/var/data") if RENDER_WEB else BASE_DIR
MEDIA_ROOT = absolute_path("DJANGO_MEDIA_ROOT", upload_root / "media")
# Existing file keys are read from this archive only. New writes use Cloudinary.
PRIVATE_MEDIA_ROOT = absolute_path("DJANGO_PRIVATE_MEDIA_ROOT", upload_root / "private-media")
CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "").strip()
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY", "").strip()
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET", "").strip()
CLOUDINARY_MEDIA_PREFIX = os.getenv("CLOUDINARY_MEDIA_PREFIX", "skssf-munderi").strip()
if not re.fullmatch(r"[a-zA-Z0-9_-]+", CLOUDINARY_MEDIA_PREFIX) or (
    CLOUDINARY_CLOUD_NAME and not re.fullmatch(r"[a-zA-Z0-9_-]+", CLOUDINARY_CLOUD_NAME)
):
    raise ImproperlyConfigured("Use letters, digits, hyphens or underscores for the Cloudinary cloud name and media prefix.")
if RENDER_WEB and any(path == upload_root or not path.is_relative_to(upload_root) for path in (MEDIA_ROOT, PRIVATE_MEDIA_ROOT)):
    raise ImproperlyConfigured("Render upload directories must be separate subdirectories of /var/data.")
public_root = (BASE_DIR.parent / "frontend").resolve()
roots = (STATIC_ROOT, MEDIA_ROOT, PRIVATE_MEDIA_ROOT, public_root)
for index, left in enumerate(roots):
    for right in roots[index + 1:]:
        if left.is_relative_to(right) or right.is_relative_to(left):
            raise ImproperlyConfigured("Static assets and upload directories must be separate.")


CSRF_FAILURE_VIEW = "accounts.security.csrf_failure"
SESSION_COOKIE_AGE = env_int("DJANGO_SESSION_COOKIE_AGE", 28800, 300, 86400)
SESSION_EXPIRE_AT_BROWSER_CLOSE = env_bool("DJANGO_SESSION_EXPIRE_AT_BROWSER_CLOSE")
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
SECURE_SSL_REDIRECT = not DEBUG
TRUST_LOOPBACK_PROXY = not DEBUG and not RENDER_WEB and env_bool("DJANGO_TRUST_LOOPBACK_PROXY")
if RENDER_WEB:
    # Render's edge provides HTTPS. Allow its internal health probe to use plain HTTP.
    SECURE_REDIRECT_EXEMPT = [r"^api/health/$"]
if RENDER_WEB or TRUST_LOOPBACK_PROXY:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_HSTS_SECONDS = 0 if DEBUG else env_int("DJANGO_HSTS_SECONDS", 31536000, 0, 63072000)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "DENY"

if not DEBUG:
    status_log_level = os.getenv("DJANGO_STATUS_LOG_LEVEL", "WARNING").upper()
    if status_log_level not in {"WARNING", "ERROR"}:
        raise ImproperlyConfigured("DJANGO_STATUS_LOG_LEVEL must be WARNING or ERROR.")
    LOGGING = {
        "version": 1,
        "disable_existing_loggers": False,
        "filters": {"safe_status": {"()": "config.http.StatusLoggingFilter"}},
        "handlers": {"status": {"class": "logging.StreamHandler", "filters": ["safe_status"]}},
        "loggers": {
            "django.request": {"handlers": ["status"], "level": status_log_level, "propagate": False},
            "django.security": {"handlers": ["status"], "level": status_log_level, "propagate": False},
        },
    }
