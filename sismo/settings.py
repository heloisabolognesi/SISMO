"""
Configurações do SISMO — sismógrafo da opinião pública.

Toda configuração sensível ou dependente de ambiente vem do arquivo `.env`
(ver `.env.example`). Em desenvolvimento local sem Docker, os serviços de
infraestrutura têm fallbacks:

- sem DATABASE_URL  -> SQLite em `db.sqlite3`
- com DATABASE_URL  -> PostgreSQL (Docker ou Supabase; ver docs/supabase.md)
- sem REDIS_URL     -> channel layer em memória e Celery em modo eager
Em Docker/produção, PostgreSQL e Redis são obrigatórios.
"""
import os
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env(
    DEBUG=(bool, False),
    ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    CSRF_TRUSTED_ORIGINS=(list, []),
    REDIS_URL=(str, ""),
    SENTIMENT_BACKEND=(str, "pysentimiento"),
    AUTHOR_HASH_SALT=(str, "troque-este-salt"),
    YOUTUBE_API_KEY=(str, ""),
    YOUTUBE_DAILY_QUOTA=(int, 10000),
    YOUTUBE_QUOTA_STOP_RATIO=(float, 0.9),
    BLUESKY_HANDLE=(str, ""),
    BLUESKY_APP_PASSWORD=(str, ""),
    JETSTREAM_URL=(str, "wss://jetstream2.us-east.bsky.network/subscribe"),
    EMAIL_BACKEND=(str, "django.core.mail.backends.console.EmailBackend"),
    ALERT_EMAIL_TO=(list, []),
)
environ.Env.read_env(BASE_DIR / ".env")

SECRET_KEY = env("SECRET_KEY", default="dev-inseguro-troque-no-env")
DEBUG = env("DEBUG")
ALLOWED_HOSTS = env("ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env("CSRF_TRUSTED_ORIGINS")

# Hospedagem: o Hugging Face Spaces informa o domínio público em SPACE_HOST (Render e Railway têm
# equivalentes). O app aceita esse domínio sozinho, sem precisar configurar ALLOWED_HOSTS à mão.
for _var in ("SPACE_HOST", "RENDER_EXTERNAL_HOSTNAME", "RAILWAY_PUBLIC_DOMAIN"):
    _dominio = os.environ.get(_var, "").strip()
    if _dominio:
        ALLOWED_HOSTS = [*ALLOWED_HOSTS, _dominio]
        CSRF_TRUSTED_ORIGINS = [*CSRF_TRUSTED_ORIGINS, f"https://{_dominio}"]
if os.environ.get("SPACE_HOST") or os.environ.get("RENDER") or os.environ.get("RAILWAY_ENVIRONMENT"):
    # Atrás do proxy HTTPS da hospedagem.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = True

INSTALLED_APPS = [
    "daphne",  # precisa vir antes de staticfiles para o runserver ASGI
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.humanize",
    # terceiros
    "rest_framework",
    "rest_framework.authtoken",
    "django_filters",
    "drf_spectacular",
    "drf_spectacular_sidecar",  # Swagger/ReDoc servidos localmente (funciona sem internet)
    "channels",
    "django_celery_beat",
    # SISMO
    "core",
    "sources",
    "analysis",
    "alerts",
    "api",
    "dashboard",
    "realtime",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "sismo.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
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

WSGI_APPLICATION = "sismo.wsgi.application"
ASGI_APPLICATION = "sismo.asgi.application"

# --- Banco de dados ---------------------------------------------------------
# DATABASE_URL vazio (como no .env.example) também cai no SQLite.
# Plano B da apresentação: se o INICIAR.bat não alcança o banco na nuvem, ele cria o arquivo
# ".banco_local" e todos os processos (servidor, coleta, DEMONSTRACAO.bat) usam o db.sqlite3.
BANCO_LOCAL_FORCADO = env.bool("SISMO_BANCO_LOCAL", default=False) or (BASE_DIR / ".banco_local").exists()
if os.environ.get("PYTEST_VERSION"):
    # Testes nunca usam o banco da nuvem do .env; para testar em PostgreSQL, use DATABASE_URL_TESTES.
    _url_banco = env.str("DATABASE_URL_TESTES", default="")
else:
    _url_banco = "" if BANCO_LOCAL_FORCADO else env.str("DATABASE_URL", default="")
DATABASES = {
    "default": env.db_url_config(_url_banco or f"sqlite:///{(BASE_DIR / 'db.sqlite3').as_posix()}")
}
if DATABASES["default"]["ENGINE"] == "django.db.backends.sqlite3":
    # Servidor, Jetstream e agenda gravam ao mesmo tempo: WAL permite ler enquanto
    # outro processo grava, e o timeout maior evita "database is locked".
    DATABASES["default"].setdefault("OPTIONS", {}).update({
        "timeout": 30,
        "init_command": "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
    })
else:
    # PostgreSQL (Docker, Supabase ou outro serviço).
    _db = DATABASES["default"]
    _opcoes = _db.setdefault("OPTIONS", {})
    if _db.get("HOST") not in ("", "localhost", "127.0.0.1", "postgres"):
        # Banco na nuvem (ex.: Supabase) só aceita conexão criptografada.
        _opcoes.setdefault("sslmode", "require")
        # Rede ruim: falha em 10 s com mensagem clara em vez de travar a tela.
        _opcoes.setdefault("connect_timeout", 10)
    _db["CONN_HEALTH_CHECKS"] = True
    if str(_db.get("PORT")) == "6543":
        # Pooler do Supabase em modo transação (pgBouncer): sem prepared statements,
        # sem cursores no servidor e sem manter a conexão entre requisições.
        _opcoes["prepare_threshold"] = None
        _db["DISABLE_SERVER_SIDE_CURSORS"] = True
        _db["CONN_MAX_AGE"] = 0
    else:
        # Sob ASGI (Daphne) cada requisição roda numa thread própria: conexões persistentes
        # se acumulam e esgotam o limite do banco (o session pooler do Supabase aceita só 15).
        _db["CONN_MAX_AGE"] = env.int("DB_CONN_MAX_AGE", default=0)

# --- Redis / Channels / Celery ----------------------------------------------
REDIS_URL = env("REDIS_URL")

if REDIS_URL:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [REDIS_URL]},
        }
    }
else:
    # Fallback de desenvolvimento: só funciona dentro de um único processo.
    CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}

CELERY_BROKER_URL = REDIS_URL or "memory://"
CELERY_RESULT_BACKEND = None
CELERY_TASK_ALWAYS_EAGER = not bool(REDIS_URL)
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_TIMEZONE = "America/Sao_Paulo"
CELERY_BEAT_SCHEDULER = "django_celery_beat.schedulers:DatabaseScheduler"
# O DatabaseScheduler sincroniza esta tabela no banco; intervalos podem ser
# ajustados depois pelo admin (Periodic tasks).
CELERY_BEAT_SCHEDULE = {
    "bluesky-busca-15min": {"task": "sources.bluesky_busca", "schedule": 15 * 60},
    "bluesky-metricas-30min": {"task": "sources.bluesky_metricas", "schedule": 30 * 60},
    "youtube-descoberta-6h": {"task": "sources.youtube_descoberta", "schedule": 6 * 3600},
    "youtube-comentarios-20min": {"task": "sources.youtube_comentarios", "schedule": 20 * 60},
    "youtube-metricas-3h": {"task": "sources.youtube_metricas", "schedule": 3 * 3600},
    "analise-pendentes-5min": {"task": "analysis.reprocessar_pendentes", "schedule": 5 * 60},
    "topicos-1h": {"task": "analysis.descobrir_topicos", "schedule": 3600},
    "abalos-5min": {"task": "alerts.detectar_abalos", "schedule": 5 * 60},
}

# --- Autenticação -----------------------------------------------------------
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Internacionalização ----------------------------------------------------
LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True

# --- Arquivos estáticos -----------------------------------------------------
STATIC_URL = "static/"
STATICFILES_DIRS = [BASE_DIR / "static"]
STATIC_ROOT = BASE_DIR / "staticfiles"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- DRF / OpenAPI ----------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
        "rest_framework.authentication.TokenAuthentication",
    ],
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    # O painel faz várias leituras por tela (no Lado a lado, uma por marca e rede): limites altos para
    # o uso pelo navegador, mas ainda protegendo a API de abusos.
    "DEFAULT_THROTTLE_RATES": {"anon": "600/min", "user": "1200/min"},
}

SPECTACULAR_SETTINGS = {
    "TITLE": "SISMO API",
    "DESCRIPTION": (
        "API do SISMO: monitoramento de reputação de marcas no Bluesky e no YouTube.\n\n"
        "Recursos: estações (marcas), posts, métricas em janelas de 15 min, tópicos (TF-IDF + NMF), "
        "tendências, abalos (crises) e comparativo.\n\n"
        "**Fonte:** os endpoints de dados aceitam `?fonte=bluesky|youtube`; sem o parâmetro (ou com "
        "`combinado`), os dados somam todas as redes.\n\n"
        "**Autenticação:** leitura pública. Escrita exige sessão (login no admin) ou token "
        "(`Authorization: Token <chave>`, obtido em `POST /api/token/`).\n\n"
        "**Limites:** 600 requisições/min sem login, 1200/min com login (HTTP 429 com `Retry-After`)."
    ),
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "SWAGGER_UI_DIST": "SIDECAR",
    "SWAGGER_UI_FAVICON_HREF": "SIDECAR",
    "REDOC_DIST": "SIDECAR",
}

# --- Domínio SISMO ----------------------------------------------------------
SENTIMENT_BACKEND = env("SENTIMENT_BACKEND")  # "pysentimiento" | "textblob"
# Fonte de dados do painel: "api" (dados reais) ou "simulador" (reserva para
# apresentação). Também pode ser forçada pela URL: ?fonte=simulador
SISMO_FONTE_DADOS = env("SISMO_FONTE_DADOS", default="api")
# Detecção de abalos também por fonte (Bluesky e YouTube separados), além do combinado.
QUAKE_PER_SOURCE = env.bool("QUAKE_PER_SOURCE", default=True)
AUTHOR_HASH_SALT = env("AUTHOR_HASH_SALT")

YOUTUBE_API_KEY = env("YOUTUBE_API_KEY")
YOUTUBE_DAILY_QUOTA = env("YOUTUBE_DAILY_QUOTA")
YOUTUBE_QUOTA_STOP_RATIO = env("YOUTUBE_QUOTA_STOP_RATIO")

BLUESKY_HANDLE = env("BLUESKY_HANDLE")
BLUESKY_APP_PASSWORD = env("BLUESKY_APP_PASSWORD")
JETSTREAM_URL = env("JETSTREAM_URL")

# --- E-mail -----------------------------------------------------------------
EMAIL_BACKEND = env("EMAIL_BACKEND")
EMAIL_HOST = env("EMAIL_HOST", default="")
EMAIL_PORT = env.int("EMAIL_PORT", default=587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="SISMO <alertas@sismo.local>")
ALERT_EMAIL_TO = env("ALERT_EMAIL_TO")
SITE_URL = env("SITE_URL", default=os.environ.get("RENDER_EXTERNAL_URL") or "http://localhost:8000").rstrip("/")

# --- Logging estruturado ----------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "kv": {
            "format": "ts=%(asctime)s level=%(levelname)s logger=%(name)s msg=%(message)s",
        },
    },
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "kv"}},
    "root": {"handlers": ["console"], "level": "INFO"},
    "loggers": {
        "sismo": {"handlers": ["console"], "level": env("LOG_LEVEL", default="INFO"), "propagate": False},
    },
}
