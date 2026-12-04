@Controller({ path: 'billing', version: '1' })
export class BillingController {
  @Get('invoices')
  listInvoices(): unknown[] {
    return [];
  }

  @Version('2')
  @Post('pay')
  payInvoice(): { paid: boolean } {
    return { paid: true };
  }

  @Delete('legacy-void')
  legacyVoid(): { voided: boolean } {
    return { voided: true };
  }
}
