"""
Casamento de posts com estações.

Normaliza o texto (minúsculas, sem acento) e procura cada termo da estação
como palavra inteira: "ifood" casa com "#ifood" e "o iFood atrasou", mas não
com "ifoodie". Posts escritos pelo próprio perfil da marca (DID resolvido a
partir do handle) também casam.
"""
import logging
import re
import time
from dataclasses import dataclass, field

from core.models import Station
from core.textos import normalizar

log = logging.getLogger("sismo.coleta")


@dataclass
class Regra:
    station_id: int
    slug: str
    padrao: re.Pattern
    idiomas: set = field(default_factory=set)
    dids: set = field(default_factory=set)


def compilar(termos):
    """Uma única regex por estação: (?<![a-z0-9])(termo1|termo2)(?![a-z0-9])."""
    termos = sorted({t for t in termos if t}, key=len, reverse=True)
    if not termos:
        return None
    alternativas = "|".join(re.escape(t).replace(r"\ ", r"\s+") for t in termos)
    return re.compile(rf"(?<![a-z0-9])(?:{alternativas})(?![a-z0-9])")


class Casador:
    """Mantém as regras das estações ativas e as recarrega periodicamente."""

    def __init__(self, recarregar_a_cada=60, resolver_dids=None):
        self.recarregar_a_cada = recarregar_a_cada
        self.resolver_dids = resolver_dids  # função handle -> did (opcional)
        self.regras: list[Regra] = []
        self._carregado_em = 0.0
        self._cache_dids: dict[str, str] = {}

    def carregar(self):
        regras = []
        for st in Station.objects.filter(active=True):
            padrao = compilar(st.matching_terms())
            if not padrao:
                continue
            dids = set()
            if self.resolver_dids:
                for h in st.bluesky_handles:
                    if h not in self._cache_dids:
                        try:
                            self._cache_dids[h] = self.resolver_dids(h)
                        except Exception as exc:  # handle inexistente não derruba a coleta
                            log.warning("handle_nao_resolvido handle=%s erro=%s", h, exc)
                            self._cache_dids[h] = ""
                    if self._cache_dids[h]:
                        dids.add(self._cache_dids[h])
            regras.append(Regra(st.id, st.slug, padrao, {i.lower() for i in st.languages}, dids))
        self.regras = regras
        self._carregado_em = time.monotonic()
        log.info("regras_carregadas estacoes=%s", ",".join(r.slug for r in regras) or "-")
        return regras

    def vencido(self):
        return time.monotonic() - self._carregado_em > self.recarregar_a_cada

    def atualizar_se_preciso(self):
        if self.vencido():
            self.carregar()

    def casar(self, texto, idiomas=None, autor_did=None):
        """Retorna os ids das estações que casam com o post."""
        norm = normalizar(texto)
        idiomas_post = {i.split("-")[0].lower() for i in (idiomas or [])}
        resultado = []
        for r in self.regras:
            if r.idiomas and idiomas_post and not (r.idiomas & idiomas_post):
                continue
            if (autor_did and autor_did in r.dids) or r.padrao.search(norm):
                resultado.append(r.station_id)
        return resultado
