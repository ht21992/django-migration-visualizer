from django.urls import path

from .views import MigrationGraphAPIView, MigrationGraphPageView

app_name = "migration_visualizer"

urlpatterns = [
    path("", MigrationGraphPageView.as_view(), name="index"),
    path("api/graph/", MigrationGraphAPIView.as_view(), name="graph-api"),
]
