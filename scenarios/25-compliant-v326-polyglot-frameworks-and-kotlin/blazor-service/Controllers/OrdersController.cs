[Route("api/[controller]")]
public class OrdersController
{
    [HttpGet]
    public string List() => "ok";
}
