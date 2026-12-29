// WCAG 2.2 AA + VRT deterministic animations:disabled + pseudo-loc qps-ploc + RTL
export const a11ySuiteMarker = {
  tags: ['wcag22aa'],
  reducedMotion: 'reduce',
  forcedColors: 'active',
  locale: 'qps-ploc',
  dir: 'rtl',
  screenshotSnippet: "await expect(page).toHaveScreenshot('campaign.png', { animations: 'disabled' })",
};
