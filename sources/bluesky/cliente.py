"""
Clientes do Bluesky (SDK atproto).

- publico(): AppView público, sem login. Usado para resolver handles e
  atualizar métricas (getPosts).
- autenticado(): login com app password (.env). A sessão é guardada em
  CollectorState e reaproveitada, porque createSession tem limite baixo
  (30 a cada 5 min, 300 por dia).
"""
import logging
from functools import lru_cache

from atproto import Client, SessionEvent
from django.conf import settings

from sources.models import CollectorState

log = logging.getLogger("sismo.bluesky")

APPVIEW_PUBLICO = "https://public.api.bsky.app/xrpc"
CHAVE_SESSAO = "bluesky.sessao"


class CredenciaisAusentes(RuntimeError):
    pass


@lru_cache(maxsize=1)
def publico():
    return Client(base_url=APPVIEW_PUBLICO)


def resolver_handle(handle):
    return publico().com.atproto.identity.resolve_handle(params={"handle": handle.lstrip("@")}).did


def _guardar_sessao(evento, sessao):
    if evento in (SessionEvent.CREATE, SessionEvent.REFRESH):
        CollectorState.objects.update_or_create(key=CHAVE_SESSAO, defaults={"value": {"sessao": sessao.export()}})


_cliente_auth = None


def autenticado():
    global _cliente_auth
    if _cliente_auth is not None:
        return _cliente_auth
    if not (settings.BLUESKY_HANDLE and settings.BLUESKY_APP_PASSWORD):
        raise CredenciaisAusentes("Defina BLUESKY_HANDLE e BLUESKY_APP_PASSWORD no .env.")
    cliente = Client()
    cliente.on_session_change(_guardar_sessao)
    salvo = CollectorState.objects.filter(key=CHAVE_SESSAO).first()
    if salvo and salvo.value.get("sessao"):
        try:
            cliente.login(session_string=salvo.value["sessao"])
            log.info("sessao_reaproveitada handle=%s", settings.BLUESKY_HANDLE)
            _cliente_auth = cliente
            return cliente
        except Exception as exc:
            log.warning("sessao_expirada erro=%s; novo login", exc)
    cliente.login(settings.BLUESKY_HANDLE, settings.BLUESKY_APP_PASSWORD)
    log.info("login_ok handle=%s", settings.BLUESKY_HANDLE)
    _cliente_auth = cliente
    return cliente


def status_http(exc):
    """Extrai o status HTTP de uma exceção do SDK atproto (ou None)."""
    resp = getattr(exc, "response", None)
    return getattr(resp, "status_code", None)
