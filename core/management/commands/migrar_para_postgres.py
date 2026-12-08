"""Copia todos os dados do SQLite local para o PostgreSQL do DATABASE_URL (ex.: Supabase).

Uso:
    1. Coloque a connection string do Supabase em DATABASE_URL, no .env.
    2. python manage.py migrar_para_postgres
       (ou, de outro PostgreSQL: --origem postgresql://usuario:senha@host:5432/banco)

O comando cria as tabelas no destino (migrate) e copia marcas, posts, métricas,
crises, usuários e agendamentos. O db.sqlite3 não é alterado.
"""
import io
import tempfile

import environ
from pathlib import Path

from django.apps import apps
from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import connections

# Recriados pelo migrate ou descartáveis; copiá-los causaria conflito de chave.
EXCLUIR = ["contenttypes", "auth.permission", "admin.logentry", "sessions"]


class Command(BaseCommand):
    help = "Copia os dados do db.sqlite3 para o PostgreSQL definido em DATABASE_URL (ex.: Supabase)."

    def add_arguments(self, parser):
        parser.add_argument("--origem", default=str(Path(settings.BASE_DIR) / "db.sqlite3"),
                            help="Arquivo SQLite ou URL de outro PostgreSQL (padrão: db.sqlite3 do projeto).")
        parser.add_argument("--forcar", action="store_true",
                            help="Copia mesmo que o destino já tenha dados (pode duplicar ou falhar).")

    def handle(self, *args, origem, forcar, **opcoes):
        destino = connections["default"]
        if destino.vendor != "postgresql":
            raise CommandError("Defina DATABASE_URL no .env com a connection string do PostgreSQL/Supabase.")
        if "://" in origem:
            cfg_origem = environ.Env.db_url_config(origem)
            if cfg_origem.get("HOST") not in ("", "localhost", "127.0.0.1"):
                cfg_origem.setdefault("OPTIONS", {}).setdefault("sslmode", "require")
            if cfg_origem["HOST"] == destino.settings_dict["HOST"] and cfg_origem["NAME"] == destino.settings_dict["NAME"]                     and cfg_origem.get("USER") == destino.settings_dict.get("USER"):
                raise CommandError("A origem é o mesmo banco do destino.")
        elif not Path(origem).exists():
            raise CommandError(f"SQLite de origem não encontrado: {origem}")
        else:
            cfg_origem = {"ENGINE": "django.db.backends.sqlite3", "NAME": origem, "OPTIONS": {"timeout": 60}}

        connections.settings["origem"] = connections.configure_settings({
            "default": dict(destino.settings_dict),
            "origem": cfg_origem,
        })["origem"]

        try:
            self.stdout.write(f"Destino: {destino.settings_dict['HOST']} / {destino.settings_dict['NAME']}")
            self.stdout.write("1/3 Criando as tabelas no destino (migrate)")
            call_command("migrate", database="default", interactive=False, verbosity=0)

            if not forcar:
                ocupados = [m._meta.label for m in apps.get_models()
                            if m._meta.app_label in ("core", "sources", "analysis", "alerts")
                            and m.objects.using("default").exists()]
                if ocupados:
                    raise CommandError(
                        "O destino já tem dados (" + ", ".join(ocupados[:4]) + "). "
                        "Use --forcar para copiar mesmo assim.")

            with tempfile.TemporaryDirectory() as pasta:
                arquivo = str(Path(pasta) / "dados.json")
                self.stdout.write("2/3 Lendo a origem")
                # Em memória e gravado em UTF-8: o "output=" do dumpdata usa a codificação do
                # Windows (cp1252) e falha com emojis dos posts.
                dados = io.StringIO()
                call_command("dumpdata", database="origem", exclude=EXCLUIR, natural_foreign=True,
                             natural_primary=True, stdout=dados, verbosity=0)
                Path(arquivo).write_text(dados.getvalue(), encoding="utf-8")
                del dados
                self.stdout.write("3/3 Gravando no PostgreSQL")
                call_command("loaddata", arquivo, database="default", verbosity=1)
        finally:
            connections["origem"].close()
            del connections.settings["origem"]

        self.stdout.write(self.style.SUCCESS("Pronto. O SISMO já está usando o PostgreSQL do DATABASE_URL."))
