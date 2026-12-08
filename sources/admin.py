from django.conf import settings
from django.contrib import admin
from django.utils import timezone

from .cota import dia_da_cota
from .models import CollectorState, Post, QuotaUsage


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ("created_at", "station", "source", "kind", "trecho", "autor", "likes", "reposts", "replies", "sentimento")
    list_filter = ("station", "source", "kind", "language", "sentiment__label")
    search_fields = ("text", "external_id")
    date_hierarchy = "created_at"
    list_select_related = ("station", "sentiment")
    raw_id_fields = ("parent_video",)
    # LGPD: o hash do autor não é editável e aparece truncado na lista.
    readonly_fields = ("author_hash", "collected_at", "metrics_updated_at", "raw")
    list_per_page = 50

    @admin.display(description="texto")
    def trecho(self, obj):
        return obj.text[:90]

    @admin.display(description="autor")
    def autor(self, obj):
        return obj.author_short

    @admin.display(description="sentimento")
    def sentimento(self, obj):
        s = getattr(obj, "sentiment", None)
        return f"{s.label} {s.score:+.2f}" if s else "—"


@admin.register(QuotaUsage)
class QuotaUsageAdmin(admin.ModelAdmin):
    list_display = ("called_at", "date", "endpoint", "units", "station", "detail")
    list_filter = ("date", "endpoint", "api")
    date_hierarchy = "called_at"

    def changelist_view(self, request, extra_context=None):
        hoje = dia_da_cota(timezone.now())
        usado = QuotaUsage.used_on(hoje)
        extra_context = {**(extra_context or {}), "title": f"Uso de cota · hoje {usado} de {settings.YOUTUBE_DAILY_QUOTA} unidades"}
        return super().changelist_view(request, extra_context)


@admin.register(CollectorState)
class CollectorStateAdmin(admin.ModelAdmin):
    list_display = ("key", "updated_at", "value")
    readonly_fields = ("updated_at",)
