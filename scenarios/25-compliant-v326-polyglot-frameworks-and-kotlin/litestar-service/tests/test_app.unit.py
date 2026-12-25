from src.app import ItemsController, api_router


def test_router_registered() -> None:
    assert ItemsController.path == "/items"
    assert api_router is not None
