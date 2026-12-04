@Controller({ path: 'orders', version: '1' })
export class OrdersController {
  @Get('list')
  listOrders(): unknown[] {
    return [];
  }

  @Version('2')
  @Post('create')
  createOrder(): { created: boolean } {
    return { created: true };
  }
}
