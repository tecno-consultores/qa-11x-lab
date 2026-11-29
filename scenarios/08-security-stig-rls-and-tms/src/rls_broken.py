class AsyncSession:
    pass


# Intentional SEC-13 defect: tenant binding omits event hook persistence across commits
async def bind_tenant_context(session: AsyncSession, tenant_id: str) -> None:
    _stmt = f"SET LOCAL app.current_tenant_id = '{tenant_id}'"
    _ = (session, _stmt)
