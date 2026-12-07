from django.urls import path

from . import views


urlpatterns = [
    path("developer/", views.index, name="developer-frontend"),
    path("instructor/", views.index, name="instructor-frontend"),
    path("parking/", views.index, name="parking-frontend"),
    path("", views.index, name="frontend"),
]
