from django.urls import include, path

urlpatterns = [
    path("migviz/", include("migration_visualizer.urls")),
]
