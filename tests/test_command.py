import json
import tempfile
from pathlib import Path

from django.core.management import call_command
from django.test import TestCase


class ExportMigrationGraphCommandTests(TestCase):
    databases = {"default"}

    def test_export_command_writes_json_file(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            output = Path(tmpdir) / "migration_graph.json"

            call_command(
                "export_migration_graph",
                "--output",
                str(output),
            )

            self.assertTrue(output.exists())
            data = json.loads(output.read_text(encoding="utf-8"))
            self.assertIn("nodes", data)
            self.assertIn("edges", data)
