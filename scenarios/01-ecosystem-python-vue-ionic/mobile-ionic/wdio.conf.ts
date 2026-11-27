export interface WdioMobileConfig {
  readonly runner: 'local';
  readonly port: number;
  readonly specs: readonly string[];
  readonly maxInstances: number;
  readonly capabilities: ReadonlyArray<Record<string, string>>;
}

export const config: WdioMobileConfig = {
  runner: 'local',
  port: 4723,
  specs: ['./e2e/**/*.e2e.ts'],
  maxInstances: 1,
  capabilities: [
    {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:deviceName': 'Pixel_API_34',
    },
  ],
};
