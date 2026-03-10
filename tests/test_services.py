from django.test import TestCase

from migration_visualizer.services import GraphOptions, collect_migration_data


class MigrationServiceTests(TestCase):
    databases = {"default"}

    def test_collect_migrations_returns_payload(self):
        payload = collect_migration_data(GraphOptions())

        self.assertIn("meta", payload)
        self.assertIn("nodes", payload)
        self.assertIn("edges", payload)

    def test_filter_by_app_label(self):
        payload = collect_migration_data(
            GraphOptions(app_label="auth", include_django_apps=True)
        )
        for node in payload["nodes"]:
            self.assertEqual(node["app_label"], "auth")
