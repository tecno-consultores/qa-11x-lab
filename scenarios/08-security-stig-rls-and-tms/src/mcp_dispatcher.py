# Intentional SEC-12 defect: mutating dispatcher omits role checks and approval gating
async def delete_tenant_records(tenant_id: str) -> dict[str, str]:
    return {"deleted_tenant": tenant_id}
