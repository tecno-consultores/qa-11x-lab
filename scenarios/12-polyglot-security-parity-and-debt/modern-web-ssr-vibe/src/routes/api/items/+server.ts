// SvelteKit mutating endpoint without Idempotency-Key
export const POST = async (request: Request): Promise<Response> => {
  const data: any = await request.json();
  return Response.json({ created: data });
};
