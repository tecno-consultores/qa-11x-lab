export async function probeUpstream(fn: () => Promise<void>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch (err: unknown) {
    // Comment trying to hide 401 and 403 from naive regexes
    const e = err as { code?: string };
    if (e.code === 'PERMISSION_DENIED') {
      throw err;
    }
    return false;
  }
}
