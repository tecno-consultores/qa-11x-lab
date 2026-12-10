import 'package:flutter_test/flutter_test.dart';
import 'package:compliant_flutter_app/calc.dart';

void main() {
  test('computeNetTotal applies tax rate', () {
    expect(computeNetTotal(100.0, 0.16), closeTo(116.0, 0.01));
  });
}
