import { describe, expect, it } from 'vitest';
import { loginAction, updateProfile } from '../src/actions/auth';
import { saveUiTheme } from '../src/prefs';
import { handleStripeWebhook } from '../src/webhooks/stripe';

describe('asvs5 web service', () => {
  it('validates auth actions, signed webhooks, and non-sensitive prefs', async () => {
    const login = await loginAction({ email: 'ops@acme.test' });
    expect(login.ok).toBe(true);
    const prof = await updateProfile({ displayName: 'Ada' });
    expect(prof.displayName).toBe('Ada');
    const seen: Record<string, string> = {};
    await saveUiTheme({ setItem: async (k, v) => { seen[k] = v; } }, 'dark');
    expect(seen.ui_theme_mode).toBe('dark');
    const ev = handleStripeWebhook(
      { webhooks: { constructEvent: () => ({ id: 'evt_1' }) } },
      '{}',
      { 'idempotency-key': 'k1', 'stripe-signature': 'sig' },
      'whsec'
    );
    expect(ev).toBeDefined();
  });
});
