export function setup(app: { setGlobalPrefix: (p: string) => void }): void {
  app.setGlobalPrefix('api');
}
