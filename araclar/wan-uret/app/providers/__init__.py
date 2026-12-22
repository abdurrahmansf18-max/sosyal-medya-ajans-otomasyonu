"""Sağlayıcılar isteğe bağlı yüklenir; GPU paketleri hafif imajda yoktur."""
from importlib import import_module

def sec(mod):
    return import_module("app.providers." + {"sahte": "sahte", "uzak": "zerogpu", "higgsfield": "higgsfield",
                                             "yerel": "yerel"}[mod]).uret
