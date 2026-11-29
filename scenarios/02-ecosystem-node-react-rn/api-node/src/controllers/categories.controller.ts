export interface TicketCategory {
  readonly slug: string;
  readonly label: string;
}

function Controller(_prefix: string): ClassDecorator {
  return () => undefined;
}

function Get(_path?: string): MethodDecorator {
  return () => undefined;
}

function UseGuards(..._guards: readonly string[]): MethodDecorator {
  return () => undefined;
}

function Cron(_expr: string): MethodDecorator {
  return () => undefined;
}

@Controller('api/v1/categories')
export class CategoriesController {
  @UseGuards('JwtAuthGuard')
  @Get()
  listCategories(): readonly TicketCategory[] {
    return [
      { slug: 'billing', label: 'Billing & Invoices' },
      { slug: 'technical', label: 'Technical Support' },
      { slug: 'access', label: 'Identity & Access' },
    ];
  }

  @Cron('0 */6 * * *')
  syncCategoryCache(): void {
    // Periodic SLA category cache refresh (async_jobs Ground Truth).
  }
}
