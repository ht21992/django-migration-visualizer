from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from django.db import connections
from django.db.migrations.loader import MigrationLoader


DJANGO_INTERNAL_APPS = {
    "admin",
    "auth",
    "contenttypes",
    "sessions",
    "messages",
    "staticfiles",
}


@dataclass
class GraphOptions:
    app_label: str | None = None
    include_django_apps: bool = False
    database: str = "default"


def should_include_app(app_label: str, options: GraphOptions) -> bool:
    if options.app_label and app_label != options.app_label:
        return False

    if not options.include_django_apps and app_label in DJANGO_INTERNAL_APPS:
        return False

    return True


def operation_to_dict(operation: Any) -> dict[str, Any]:
    return {
        "type": operation.__class__.__name__,
        "description": str(operation),
    }


def collect_migration_data(options: GraphOptions | None = None) -> dict[str, Any]:
    options = options or GraphOptions()

    connection = connections[options.database]
    loader = MigrationLoader(connection, ignore_no_migrations=True)

    nodes = []
    edges = []

    for key, migration in loader.disk_migrations.items():
        app_label, migration_name = key

        if not should_include_app(app_label, options):
            continue

        migration_id = f"{app_label}.{migration_name}"

        operations = [operation_to_dict(op) for op in migration.operations]

        replaces = []
        for item in getattr(migration, "replaces", []) or []:
            replaces.append(f"{item[0]}.{item[1]}")

        nodes.append(
            {
                "id": migration_id,
                "app_label": app_label,
                "name": migration_name,
                "label": f"{app_label}.{migration_name}",
                "dependencies": [
                    f"{dep[0]}.{dep[1]}" for dep in migration.dependencies
                ],
                "run_before": [f"{rb[0]}.{rb[1]}" for rb in migration.run_before],
                "replaces": replaces,
                "initial": bool(getattr(migration, "initial", False)),
                "operation_count": len(operations),
                "operations": operations,
            }
        )

    included_ids = {node["id"] for node in nodes}

    for node in nodes:
        for dependency in node["dependencies"]:
            if dependency in included_ids:
                edges.append(
                    {
                        "from": dependency,
                        "to": node["id"],
                        "type": "dependency",
                    }
                )

        for run_before in node["run_before"]:
            if run_before in included_ids:
                edges.append(
                    {
                        "from": node["id"],
                        "to": run_before,
                        "type": "run_before",
                    }
                )

        for replaced in node["replaces"]:
            if replaced in included_ids:
                edges.append(
                    {
                        "from": replaced,
                        "to": node["id"],
                        "type": "replaced_by",
                    }
                )

    nodes.sort(key=lambda n: (n["app_label"], n["name"]))
    edges.sort(key=lambda e: (e["from"], e["to"], e["type"]))

    app_counts = {}
    for node in nodes:
        app_counts[node["app_label"]] = app_counts.get(node["app_label"], 0) + 1

    return {
        "meta": {
            "app_label": options.app_label,
            "include_django_apps": options.include_django_apps,
            "database": options.database,
            "migration_count": len(nodes),
            "edge_count": len(edges),
            "app_count": len(app_counts),
        },
        "apps": [
            {"app_label": app_label, "migration_count": count}
            for app_label, count in sorted(app_counts.items())
        ],
        "nodes": nodes,
        "edges": edges,
    }
