from django.urls import path

from . import views

app_name = "dashboard"

urlpatterns = [
    path("", views.sala, name="sala"),
    path("_componentes/", views.componentes, name="componentes"),
    path("estacoes/", views.estacoes, name="estacoes"),
    path("topicos/", views.topicos, name="topicos"),
    path("abalos/", views.abalos, name="abalos"),
    path("abalos/<str:abalo_id>/", views.abalo_detalhe, name="abalo_detalhe"),
    path("comparativo/", views.comparativo, name="comparativo"),
    path("laudo/", views.laudo_indice, name="laudo_indice"),
    path("laudo/<slug:estacao>/", views.laudo, name="laudo"),
]
