export function pingOnly(): void {
  void fetch("/api/other");
}
