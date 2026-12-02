export async function loadBffStatus(event: { fetch: typeof fetch }): Promise<unknown> {
  const res = await event.fetch('/api/v1/bff/status');
  if (!res.ok) throw new Error('bff_unavailable');
  return res.json();
}
