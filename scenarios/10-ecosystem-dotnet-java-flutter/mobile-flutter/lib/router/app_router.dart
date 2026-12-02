import 'package:go_router/go_router.dart';
import '../screens/shipments_screen.dart';

final appRouter = GoRouter(
  routes: [
    GoRoute(
      path: '/shipments',
      builder: (context, state) => const ShipmentsScreen(),
    ),
    GoRoute(
      path: '/warehouses',
      builder: (context, state) => const ShipmentsScreen(),
    ),
  ],
);
