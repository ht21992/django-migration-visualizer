from django import forms


class MigrationFilterForm(forms.Form):
    app_label = forms.CharField(required=False)
    include_django_apps = forms.BooleanField(required=False, initial=False)
