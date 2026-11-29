class Router:
    def websocket(self, path: str):
        def decorator(fn):
            return fn
        return decorator


router = Router()


# Intentional SEC-02 defect: WebSocket route lacks Origin validation and 4403 guard
@router.websocket("/ws/alerts")
async def alerts_stream(websocket):
    await websocket.accept()
