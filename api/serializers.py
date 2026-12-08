from django.utils.text import slugify
from rest_framework import serializers

from core.models import Station


class StationSerializer(serializers.ModelSerializer):
    """Estação com nomes de campo em português (os mesmos que o front usa)."""

    nome = serializers.CharField(source="name", max_length=80)
    codigo = serializers.CharField(source="code", max_length=2)
    setor = serializers.CharField(source="sector", required=False, allow_blank=True)
    artigo = serializers.ChoiceField(source="article", choices=Station.Artigo.choices, required=False)
    termos = serializers.ListField(source="terms", child=serializers.CharField(max_length=80), allow_empty=False)
    hashtags = serializers.ListField(child=serializers.CharField(max_length=80), required=False)
    handles = serializers.ListField(source="bluesky_handles", child=serializers.CharField(max_length=120), required=False)
    canais = serializers.ListField(source="youtube_channel_ids", child=serializers.CharField(max_length=60), required=False)
    videos = serializers.ListField(source="youtube_video_ids", child=serializers.CharField(max_length=20), required=False)
    idiomas = serializers.ListField(source="languages", child=serializers.CharField(max_length=5), required=False)
    ativa = serializers.BooleanField(source="active", required=False)
    sensibilidade = serializers.FloatField(source="alert_z_threshold", min_value=1.0, max_value=6.0, required=False)
    cooldown = serializers.IntegerField(source="alert_cooldown_minutes", min_value=5, max_value=1440, required=False)
    slug = serializers.SlugField(required=False)

    class Meta:
        model = Station
        fields = ["id", "slug", "nome", "codigo", "setor", "artigo", "termos", "hashtags", "handles", "canais", "videos",
                  "idiomas", "ativa", "sensibilidade", "cooldown"]

    def validate_hashtags(self, valor):
        return [h if h.startswith("#") else f"#{h}" for h in valor]

    def validate_codigo(self, valor):
        return valor.zfill(2)

    def create(self, dados):
        dados["slug"] = dados.get("slug") or slugify(dados["name"])
        if Station.objects.filter(slug=dados["slug"]).exists():
            raise serializers.ValidationError({"slug": f'Já existe uma estação com o identificador "{dados["slug"]}".'})
        return super().create(dados)

    def update(self, instancia, dados):
        dados.pop("slug", None)  # o identificador não muda depois de criado
        return super().update(instancia, dados)
