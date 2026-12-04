from django.contrib import admin
from django.urls import include, path

from apps.knowledge.views import knowledge_files
from apps.monitoring.views import performance, usage


urlpatterns = [
    path("admin/performance/", admin.site.admin_view(performance), name="performance"),
    path("admin/usage/", admin.site.admin_view(usage), name="usage"),
    path("admin/knowledge-files/", admin.site.admin_view(knowledge_files), name="knowledge-files"),
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.api.urls")),
    path("", include("apps.frontend.urls")),
]
