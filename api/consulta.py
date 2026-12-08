"""
Endpoints de consulta da API (etapa 8): posts, métricas, tópicos, tendências
e comparativo. Todos aceitam o parâmetro opcional `fonte` (bluesky | youtube);
sem ele, a resposta é a combinada (todas as redes).
"""
from datetime import timedelta

import django_filters
from django.db.models import Sum
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import permissions, serializers, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from alerts.models import Quake
from analysis import tendencias
from analysis.metricas import da_fonte
from analysis.models import Topic
from core.models import Station
from sources.models import Post

from .views import fonte_do_pedido

PARAM_FONTE = OpenApiParameter(
    "fonte", OpenApiTypes.STR, enum=["bluesky", "youtube", "combinado"], required=False,
    description="Rede social. Ausente ou `combinado` = todas as redes (comportamento original).",
)
PARAM_ESTACAO = OpenApiParameter("estacao", OpenApiTypes.STR, required=False, description="Slug da estação (marca), ex.: `ifood`.")


def estacao_obrigatoria(request):
    slug = request.query_params.get("estacao")
    if not slug:
        raise ValidationError({"estacao": "Informe o slug da estação (ex.: ?estacao=ifood)."})
    st = Station.objects.filter(slug=slug).first()
    if not st:
        raise ValidationError({"estacao": f'Estação "{slug}" não existe.'})
    return st


# --- Posts --------------------------------------------------------------------
class PostSerializer(serializers.ModelSerializer):
    """Post no formato da API (autor anonimizado: 4 primeiros caracteres do hash)."""

    estacao = serializers.SlugRelatedField(source="station", slug_field="slug", read_only=True)
    fonte = serializers.CharField(source="source")
    tipo = serializers.CharField(source="kind")
    texto = serializers.CharField(source="text")
    idioma = serializers.CharField(source="language")
    autor = serializers.CharField(source="author_short")
    publicado_em = serializers.DateTimeField(source="created_at")
    sentimento = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = ["id", "estacao", "fonte", "tipo", "texto", "idioma", "autor", "url", "publicado_em",
                  "likes", "reposts", "replies", "views", "sentimento"]

    def get_sentimento(self, p) -> dict | None:
        s = getattr(p, "sentiment", None)
        return {"rotulo": s.label, "score": s.score, "pos": s.prob_pos, "neu": s.prob_neu, "neg": s.prob_neg, "modelo": s.model_name} if s else None


class PostFiltro(django_filters.FilterSet):
    estacao = django_filters.CharFilter(field_name="station__slug", help_text="Slug da estação.")
    fonte = django_filters.ChoiceFilter(field_name="source", choices=Post.Source.choices, help_text="bluesky ou youtube.")
    sentimento = django_filters.ChoiceFilter(field_name="sentiment__label", choices=[("pos", "pos"), ("neu", "neu"), ("neg", "neg")],
                                             help_text="Rótulo do sentimento.")
    tipo = django_filters.ChoiceFilter(field_name="kind", choices=Post.Kind.choices)
    de = django_filters.IsoDateTimeFilter(field_name="created_at", lookup_expr="gte", help_text="Início (ISO 8601).")
    ate = django_filters.IsoDateTimeFilter(field_name="created_at", lookup_expr="lte", help_text="Fim (ISO 8601).")
    busca = django_filters.CharFilter(field_name="text", lookup_expr="icontains", help_text="Busca textual no conteúdo.")

    class Meta:
        model = Post
        fields = ["estacao", "fonte", "sentimento", "tipo", "de", "ate", "busca"]


@extend_schema_view(
    list=extend_schema(summary="Lista posts", description="Posts coletados, paginados (50 por página), do mais novo ao mais antigo."),
    retrieve=extend_schema(summary="Detalhe de um post"),
)
class PostViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Post.objects.select_related("station", "sentiment").order_by("-created_at")
    serializer_class = PostSerializer
    filterset_class = PostFiltro
    permission_classes = [permissions.AllowAny]


# --- Métricas -----------------------------------------------------------------
class MetricasView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        summary="Séries agregadas por janela",
        description="Janelas de 15 min (ou agregadas por `passo`) de uma estação: volume, contagens por sentimento, "
                    "engajamento e score médio.",
        parameters=[PARAM_ESTACAO, PARAM_FONTE,
                    OpenApiParameter("horas", OpenApiTypes.INT, description="Período em horas até agora (padrão 24, máx. 720)."),
                    OpenApiParameter("passo", OpenApiTypes.INT, description="Agregação em minutos: 15, 60 ou 1440 (padrão 15).")],
        responses=OpenApiTypes.OBJECT,
    )
    def get(self, request):
        st = estacao_obrigatoria(request)
        fonte = fonte_do_pedido(request)
        horas = min(720, max(1, int(request.query_params.get("horas", 24))))
        passo = int(request.query_params.get("passo", 15))
        if passo not in (15, 60, 1440):
            raise ValidationError({"passo": "Use 15, 60 ou 1440."})
        desde = timezone.now() - timedelta(hours=horas)
        janelas = da_fonte(fonte).filter(station=st, window_start__gte=desde).order_by("window_start")
        baldes = {}
        for w in janelas:
            t = w.window_start
            if passo == 60:
                t = t.replace(minute=0)
            elif passo == 1440:
                t = timezone.localtime(t).replace(hour=0, minute=0)
            b = baldes.setdefault(t, {"inicio": t, "volume": 0, "pos": 0, "neu": 0, "neg": 0, "engajamento": 0, "_score": 0.0})
            b["volume"] += w.volume; b["pos"] += w.pos_count; b["neu"] += w.neu_count; b["neg"] += w.neg_count
            b["engajamento"] += w.engagement; b["_score"] += w.avg_score * w.volume
        serie = []
        for b in baldes.values():
            b["score_medio"] = round(b.pop("_score") / b["volume"], 4) if b["volume"] else 0.0
            b["taxa_neg"] = round(b["neg"] / (b["pos"] + b["neu"] + b["neg"]), 4) if (b["pos"] + b["neu"] + b["neg"]) else None
            serie.append(b)
        return Response({"estacao": st.slug, "fonte": fonte or "combinado", "passo_min": passo, "janelas": serie})


# --- Tópicos ------------------------------------------------------------------
class TopicSerializer(serializers.ModelSerializer):
    estacao = serializers.SlugRelatedField(source="station", slug_field="slug", read_only=True)
    fonte = serializers.SerializerMethodField()
    rotulo = serializers.CharField(source="label")
    termos = serializers.JSONField(source="terms")
    inicio_janela = serializers.DateTimeField(source="window_start")
    fim_janela = serializers.DateTimeField(source="window_end")
    sentimento_medio = serializers.FloatField(source="avg_sentiment")
    crescimento = serializers.FloatField(source="growth", allow_null=True)

    class Meta:
        model = Topic
        fields = ["id", "estacao", "fonte", "rotulo", "termos", "volume", "sentimento_medio", "crescimento", "inicio_janela", "fim_janela"]

    def get_fonte(self, t) -> str:
        return t.source or "combinado"


class TopicosView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(summary="Tópicos (placas) mais recentes",
                   description="Tópicos da última execução do TF-IDF + NMF de uma estação.",
                   parameters=[PARAM_ESTACAO, PARAM_FONTE], responses=TopicSerializer(many=True))
    def get(self, request):
        st = estacao_obrigatoria(request)
        fonte = fonte_do_pedido(request)
        filtro = {"source": fonte} if fonte else {"source__isnull": True}
        ultimo = Topic.objects.filter(station=st, **filtro).order_by("-window_end").values_list("window_end", flat=True).first()
        qs = Topic.objects.filter(station=st, window_end=ultimo, **filtro).order_by("-volume") if ultimo else Topic.objects.none()
        return Response(TopicSerializer(qs, many=True).data)


# --- Tendências ---------------------------------------------------------------
class TendenciasView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(summary="Termos e hashtags em ascensão",
                   description="Crescimento nas últimas 24 h vs. média dos 7 dias anteriores, com suavização (α = 5).",
                   parameters=[PARAM_ESTACAO, PARAM_FONTE, OpenApiParameter("limite", OpenApiTypes.INT, description="Máximo por lista (padrão 20).")],
                   responses=OpenApiTypes.OBJECT)
    def get(self, request):
        st = estacao_obrigatoria(request)
        r = tendencias.calcular(st, limite=min(100, int(request.query_params.get("limite", 20))), fonte=fonte_do_pedido(request))
        r["fonte"] = r["fonte"] or "combinado"
        return Response(r)


# --- Comparativo ----------------------------------------------------------------
class ComparativoView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(summary="Comparativo entre estações",
                   description="Participação na conversa, % de negativos, score médio e abalos de 2 a 5 estações.",
                   parameters=[OpenApiParameter("estacoes", OpenApiTypes.STR, required=True, description="Slugs separados por vírgula, ex.: `ifood,nubank`."),
                               PARAM_FONTE, OpenApiParameter("dias", OpenApiTypes.INT, description="Período em dias (padrão 30).")],
                   responses=OpenApiTypes.OBJECT)
    def get(self, request):
        slugs = [s for s in (request.query_params.get("estacoes") or "").split(",") if s]
        if not 2 <= len(slugs) <= 5:
            raise ValidationError({"estacoes": "Informe de 2 a 5 estações separadas por vírgula."})
        estacoes = list(Station.objects.filter(slug__in=slugs))
        faltam = set(slugs) - {s.slug for s in estacoes}
        if faltam:
            raise ValidationError({"estacoes": f"Estações inexistentes: {', '.join(sorted(faltam))}."})
        fonte = fonte_do_pedido(request)
        dias = min(30, max(1, int(request.query_params.get("dias", 30))))
        desde = timezone.now() - timedelta(days=dias)
        linhas = []
        for st in estacoes:
            ag = da_fonte(fonte).filter(station=st, window_start__gte=desde).aggregate(
                vol=Sum("volume"), pos=Sum("pos_count"), neu=Sum("neu_count"), neg=Sum("neg_count"))
            vol = ag["vol"] or 0
            cls = (ag["pos"] or 0) + (ag["neu"] or 0) + (ag["neg"] or 0)
            abalos = Quake.objects.filter(station=st, started_at__gte=desde, **({"source": fonte} if fonte else {"source__isnull": True}))
            linhas.append({
                "estacao": st.slug, "nome": st.name, "mencoes": vol,
                "taxa_neg": round((ag["neg"] or 0) / cls, 4) if cls else None,
                "score": round(((ag["pos"] or 0) - (ag["neg"] or 0)) / cls, 4) if cls else None,
                "abalos": abalos.count(), "maior_magnitude": max((q.magnitude for q in abalos), default=None),
            })
        total = sum(l["mencoes"] for l in linhas)
        for l in linhas:
            l["participacao"] = round(l["mencoes"] / total, 4) if total else 0.0
        return Response({"fonte": fonte or "combinado", "dias": dias, "estacoes": sorted(linhas, key=lambda l: -l["mencoes"])})

