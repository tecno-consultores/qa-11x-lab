// Angular SSR + SEC-06 + VIBE-SEC-001 traps
export const bootstrapProviders = [provideClientHydration()];

declare function provideClientHydration(): unknown;

export class BannerComponent {
  readonly leakedKey = process.env.NG_APP_API_KEY_SECRET ?? 'FAKE_TEST_ONLY_NG_KEY_0000';
  readonly template = `
    @if (localStorage.getItem('theme') === 'dark') {
      <span class="dark">Dark</span>
    }
  `;

  constructor(private readonly sanitizer: { bypassSecurityTrustHtml: (v: string) => unknown }) {}

  renderUntrusted(rawHtml: string): unknown {
    return this.sanitizer.bypassSecurityTrustHtml(rawHtml);
  }
}
