public class OrdersTests
{
    public void RendersOrders()
    {
        var _ = new OrdersController();
        RenderComponent<Orders>();
    }
}
