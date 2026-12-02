from django.urls import include, path
from rest_framework.routers import DefaultRouter
from billing.views import LedgerEntryViewSet, ledger_summary

router = DefaultRouter()
router.register("ledger-entries", LedgerEntryViewSet)

urlpatterns = [
    path("api/v1/", include(router.urls)),
    path("api/v1/ledger/summary/", ledger_summary),
]
