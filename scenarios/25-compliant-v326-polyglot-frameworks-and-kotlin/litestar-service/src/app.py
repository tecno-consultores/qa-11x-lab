from litestar import Controller, Router, get


class ItemsController(Controller):
    path = "/items"

    @get("/{item_id:uuid}")
    async def get_item(self, item_id: str) -> dict[str, str]:
        return {"id": item_id}


api_router = Router(path="/api/v1", route_handlers=[ItemsController])
