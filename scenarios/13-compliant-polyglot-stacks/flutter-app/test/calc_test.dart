import 'package:compliant_flutter_app/calc.dart';

void main() {
  final total = computeNetTotal(100.0, 0.16);
  if (total < 115.9) {
    throw StateError('unexpected total');
  }
}
