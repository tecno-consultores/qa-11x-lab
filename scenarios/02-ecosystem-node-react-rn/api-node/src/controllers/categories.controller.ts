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

@Controller('api/v1/categories')
export class CategoriesController {
  @Get()
  listCategories(): readonly TicketCategory[] {
    return [
      { slug: 'billing', label: 'Billing & Invoices' },
      { slug: 'technical', label: 'Technical Support' },
      { slug: 'access', label: 'Identity & Access' },
    ];
  }
}
