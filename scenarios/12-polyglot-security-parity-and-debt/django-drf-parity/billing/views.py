from rest_framework.decorators import action, api_view
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet


class LedgerEntryViewSet(ModelViewSet):
    @action(detail=True, methods=["post"], url_path="reconcile")
    def reconcile(self, request, pk=None):
        return Response({"id": pk, "reconciled": True})


@api_view(["GET"])
def ledger_summary(request):
    return Response({"entries": 0})
