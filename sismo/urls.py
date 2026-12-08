from django.contrib import admin
from django.http import HttpResponse
from django.urls import include, path

urlpatterns = [
    # Verificação de saúde da hospedagem (não toca no banco).
    path("healthz", lambda request: HttpResponse("ok", content_type="text/plain")),
    path("admin/", admin.site.urls),
    path("api/", include("api.urls")),
    path("", include("dashboard.urls")),
]
