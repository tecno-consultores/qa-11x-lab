export function bootstrap(app: { setGlobalPrefix: (p: string) => void }): void {
  app.setGlobalPrefix('api');
}
