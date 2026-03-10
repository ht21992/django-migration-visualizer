from django.http import JsonResponse
from django.shortcuts import render
from django.views import View

from .forms import MigrationFilterForm
from .serializers import build_graph_payload


class MigrationGraphPageView(View):
    template_name = "migration_visualizer/index.html"

    def get(self, request, *args, **kwargs):
        form = MigrationFilterForm(request.GET or None)
        form.is_valid()

        payload = build_graph_payload(form.cleaned_data if form.is_valid() else {})

        return render(
            request,
            self.template_name,
            {
                "form": form,
                "graph_meta": payload["meta"],
            },
        )


class MigrationGraphAPIView(View):
    def get(self, request, *args, **kwargs):
        form = MigrationFilterForm(request.GET or None)
        form.is_valid()
        payload = build_graph_payload(form.cleaned_data if form.is_valid() else {})
        return JsonResponse(payload)
