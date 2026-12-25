from litestar import Controller, Router, get


class ReportsController(Controller):
    path = "/reports"

    @get("/{report_id:uuid}")
    async def get_report(self, report_id: str) -> dict[str, str]:
        return {"id": report_id}


api_router = Router(path="/api/v1", route_handlers=[ReportsController])
