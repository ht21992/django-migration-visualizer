from django.apps import AppConfig


class MigrationVisualizerConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "migration_visualizer"
    verbose_name = "Django Migration Visualizer"
