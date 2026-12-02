from django.db import models


class LedgerEntry(models.Model):
    account_code = models.CharField(max_length=64)
    amount_cents = models.IntegerField()
