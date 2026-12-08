from django.contrib import admin

from .models import Station

admin.site.site_header = "SISMO · administração"
admin.site.site_title = "SISMO"
admin.site.index_title = "Instrumentos, registros e alertas"


@admin.register(Station)
class StationAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "slug", "sector", "active", "alert_z_threshold", "alert_cooldown_minutes", "total_posts")
    list_display_links = ("code", "name")
    list_filter = ("active", "sector")
    list_editable = ("active",)
    search_fields = ("name", "slug")
    prepopulated_fields = {"slug": ("name",)}
    readonly_fields = ("criado_em", "atualizado_em", "termos_normalizados")
    fieldsets = (
        ("Identificação", {"fields": ("name", "slug", "code", "article", "sector", "active")}),
        ("O que a agulha escuta", {
            "fields": ("terms", "hashtags", "bluesky_handles", "youtube_channel_ids", "youtube_video_ids", "languages", "termos_normalizados"),
            "description": 'Listas em JSON, ex.: ["ifood", "i food"].',
        }),
        ("Regras de alerta", {"fields": ("alert_z_threshold", "alert_cooldown_minutes", "alert_email", "alert_recipients")}),
        ("Registro", {"fields": ("criado_em", "atualizado_em"), "classes": ("collapse",)}),
    )

    @admin.display(description="posts")
    def total_posts(self, obj):
        return obj.posts.count()

    @admin.display(description="termos de casamento (normalizados)")
    def termos_normalizados(self, obj):
        return ", ".join(obj.matching_terms()) if obj.pk else "—"
