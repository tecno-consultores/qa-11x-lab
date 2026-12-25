public class OrdersControllerTests
{
    public void ReturnsOrders()
    {
        var ctrl = new OrdersController();
        _ = ctrl.List();
    }
}
