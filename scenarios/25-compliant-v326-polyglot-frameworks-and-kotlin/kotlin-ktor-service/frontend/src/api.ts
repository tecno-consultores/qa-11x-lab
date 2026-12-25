export function loadCustomers(): void {
  void fetch("/api/ktor/customers");
}
