from .services import GraphOptions, collect_migration_data


def build_graph_payload(cleaned_data: dict) -> dict:
    options = GraphOptions(
        app_label=(cleaned_data.get("app_label") or None),
        include_django_apps=cleaned_data.get("include_django_apps", False),
    )
    return collect_migration_data(options)
