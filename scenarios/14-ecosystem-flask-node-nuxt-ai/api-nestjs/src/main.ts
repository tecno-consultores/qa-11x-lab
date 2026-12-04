export async function bootstrap(app: { setGlobalPrefix: (p: string) => void }): Promise<void> {
  app.setGlobalPrefix('api');
}
