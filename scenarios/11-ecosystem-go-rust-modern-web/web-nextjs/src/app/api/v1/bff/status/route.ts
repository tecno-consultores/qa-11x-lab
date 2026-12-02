export async function GET(): Promise<Response> {
  return Response.json({ status: 'ok', service: 'billing-bff' });
}
