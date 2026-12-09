export async function saveUiTheme(
  AsyncStorage: { setItem: (k: string, v: string) => Promise<void> },
  theme: 'light' | 'dark'
): Promise<void> {
  await AsyncStorage.setItem('ui_theme_mode', theme);
}
