"""Utilitários de texto e LGPD compartilhados entre os apps."""
import hashlib
import re
import unicodedata

from django.conf import settings


def normalizar(texto: str) -> str:
    """Minúsculas, sem acento, espaços colapsados. 'Pão  Dourado' -> 'pao dourado'."""
    sem_acento = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", sem_acento.lower()).strip()


def hash_autor(identificador: str) -> str:
    """
    SHA-256 com salt do identificador do autor (handle, DID ou ID do canal).

    LGPD: o identificador em claro nunca é salvo; a interface mostra apenas os
    4 primeiros caracteres do hash. O mesmo autor gera sempre o mesmo hash,
    o que permite contar autores únicos sem saber quem são.
    """
    base = f"{settings.AUTHOR_HASH_SALT}:{(identificador or '').strip().lower()}"
    return hashlib.sha256(base.encode("utf-8")).hexdigest()
