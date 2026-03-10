from django.test import Client, TestCase
from django.urls import reverse


class MigrationGraphViewTests(TestCase):
    def setUp(self):
        self.client = Client()

    def test_html_page_loads(self):
        response = self.client.get(reverse("migration_visualizer:index"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Django Migration Visualizer")

    def test_api_returns_json(self):
        response = self.client.get(reverse("migration_visualizer:graph-api"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("nodes", data)
        self.assertIn("edges", data)
