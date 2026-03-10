import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from migration_visualizer.services import GraphOptions, collect_migration_data


class Command(BaseCommand):
    help = "Export Django migration graph metadata to a JSON file."

    def add_arguments(self, parser):
        parser.add_argument("--output", required=True, help="Output JSON path")
        parser.add_argument("--app-label", default=None)
        parser.add_argument("--include-django-apps", action="store_true")
        parser.add_argument("--indent", type=int, default=2)

    def handle(self, *args, **options):
        output = Path(options["output"])

        if output.exists() and output.is_dir():
            raise CommandError("Output path points to a directory, expected a file.")

        payload = collect_migration_data(
            GraphOptions(
                app_label=options["app_label"],
                include_django_apps=options["include_django_apps"],
            )
        )

        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(
            json.dumps(payload, indent=options["indent"], ensure_ascii=False),
            encoding="utf-8",
        )

        self.stdout.write(self.style.SUCCESS(f"Migration graph exported to {output}"))
