import asyncio

from django.core.management.base import BaseCommand

from sources.bluesky.cliente import resolver_handle
from sources.bluesky.jetstream import ConsumidorJetstream
from sources.casamento import Casador


class Command(BaseCommand):
    help = "Consome o Jetstream do Bluesky em tempo real e salva os posts que casam com as estações ativas."

    def add_arguments(self, parser):
        parser.add_argument("--duracao", type=int, default=None, help="Encerrar após N segundos (testes).")
        parser.add_argument("--do-inicio", action="store_true", help="Ignorar o cursor salvo e começar do agora.")

    def handle(self, *args, duracao=None, do_inicio=False, **opts):
        if do_inicio:
            from sources.models import CollectorState
            CollectorState.objects.filter(key="jetstream.cursor").delete()
        consumidor = ConsumidorJetstream(casador=Casador(resolver_dids=resolver_handle), duracao=duracao)
        try:
            stats = asyncio.run(consumidor.rodar())
        except KeyboardInterrupt:
            stats = consumidor.stats
        self.stdout.write(self.style.SUCCESS(f"Jetstream encerrado: {stats}"))
