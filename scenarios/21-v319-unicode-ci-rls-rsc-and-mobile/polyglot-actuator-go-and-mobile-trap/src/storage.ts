export async function persistSession(AsyncStorage: { setItem: (k: string, v: string) => Promise<void> }, jwt: string): Promise<void> {
  await AsyncStorage.setItem('access_token', jwt);
}
