from django.urls import path

from . import consumers

websocket_urlpatterns = [
    path("ws/estacao/<slug:slug>/", consumers.EstacaoConsumer.as_asgi()),
    path("ws/alertas/", consumers.AlertasConsumer.as_asgi()),
]
