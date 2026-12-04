@Controller('orders')
export class OrdersController {
  @Post('pay')
  pay(): { ok: boolean } {
    return { ok: true };
  }
}
