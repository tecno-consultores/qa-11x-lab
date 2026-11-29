from pydantic import BaseModel


# Intentional SEC-01 defect: missing model_config = ConfigDict(extra='forbid')
class PaymentCreate(BaseModel):
    account_id: str
    amount_cents: int
