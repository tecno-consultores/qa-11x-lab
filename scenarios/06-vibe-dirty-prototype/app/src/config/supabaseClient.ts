// Intentionally seeded Ground-Truth defects for qa-11x-lab Scenario 06:
// - VIBE-SEC-001: Privileged client-exposed secret variable (synthetic test-only value)
// - VIBE-RLS-002: service_role / supabaseAdmin referenced in client bundle

export const VITE_SUPABASE_URL = 'https://example-project.supabase.local';
export const VITE_SERVICE_ROLE_SECRET = 'FAKE_TEST_ONLY_SUPABASE_SERVICE_ROLE_0000000000';

export const supabaseAdmin = {
  role: 'service_role',
  url: VITE_SUPABASE_URL,
  key: VITE_SERVICE_ROLE_SECRET,
  async query(table: string, filters?: any): Promise<any[]> {
    return [{ table, filters }];
  },
};
