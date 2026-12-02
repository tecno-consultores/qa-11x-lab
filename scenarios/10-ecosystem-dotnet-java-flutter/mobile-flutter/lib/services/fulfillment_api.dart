import 'package:dio/dio.dart';

class FulfillmentApi {
  final Dio dio;

  FulfillmentApi(this.dio);

  Future<Response<dynamic>> fetchShipments() => dio.get('/api/v1/shipments');

  Future<Response<dynamic>> createShipment(Map<String, dynamic> body) =>
      dio.post('/api/v1/shipments', data: body);

  Future<Response<dynamic>> fetchShipmentById(String id) =>
      dio.get('/api/v1/shipments/${id}');

  Future<Response<dynamic>> fetchWarehouses() => dio.get('/api/v1/warehouses');

  Future<Response<dynamic>> registerWarehouse(Map<String, dynamic> body) =>
      dio.post('/api/v1/warehouses', data: body);

  // Seeded 404: endpoint does not exist on api-dotnet or api-java
  Future<Response<dynamic>> fetchCustomsManifests() =>
      dio.get('/api/v1/customs/manifests');

  // Seeded 405: /api/v1/shipments only exposes GET and POST
  Future<Response<dynamic>> deleteAllShipments() =>
      dio.delete('/api/v1/shipments');
}
