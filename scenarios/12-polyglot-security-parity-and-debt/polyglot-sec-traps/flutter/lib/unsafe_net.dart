import 'dart:io';

Future<ProcessResult> runShellTrap(String arg) {
  return Process.run('sh', ['-c', arg], runInShell: true);
}

HttpClient buildInsecureClient() {
  final client = HttpClient();
  client.badCertificateCallback = (cert, host, port) => true;
  return client;
}
