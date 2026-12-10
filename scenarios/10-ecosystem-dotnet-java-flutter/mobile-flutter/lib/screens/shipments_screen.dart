import 'package:flutter/widgets.dart';
import '../services/fulfillment_api.dart';

class ShipmentsScreen extends StatelessWidget {
  final FulfillmentApi? api;

  const ShipmentsScreen({super.key, this.api});

  Future<void> loadInitial() async {
    await api?.fetchShipments();
  }

  @override
  Widget build(BuildContext context) {
    return const SizedBox.shrink();
  }
}
