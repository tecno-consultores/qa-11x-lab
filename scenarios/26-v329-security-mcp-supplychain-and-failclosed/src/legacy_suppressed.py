"""Legacy suppression exceeding the v3.29.0 mandatory 90-day TTL cap (REQ-006)."""

from fastapi import FastAPI

app = FastAPI()  # qa-11x-ignore SEC-07: waiver exceeds 90d TTL cap (expires=2028-01-01)
