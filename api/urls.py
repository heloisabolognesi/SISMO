from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView
from rest_framework.authtoken.views import obtain_auth_token
from rest_framework.routers import DefaultRouter

from . import consulta, views

router = DefaultRouter()
router.register("estacoes", views.StationViewSet, basename="estacao")
router.register("posts", consulta.PostViewSet, basename="post")

urlpatterns = [
    path("", include(router.urls)),
    path("status/", views.StatusView.as_view(), name="status"),
    path("metricas/", consulta.MetricasView.as_view(), name="metricas"),
    path("topicos/", consulta.TopicosView.as_view(), name="topicos"),
    path("tendencias/", consulta.TendenciasView.as_view(), name="tendencias"),
    path("comparativo/", consulta.ComparativoView.as_view(), name="comparativo"),
    path("token/", obtain_auth_token, name="token"),
    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
    path("redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    path("abalos/", views.AbalosView.as_view(), name="abalos"),
    path("abalos/<str:codigo>/", views.AbaloDetalheView.as_view(), name="abalo-detalhe"),
]
