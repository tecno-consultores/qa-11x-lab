export interface MetricPoint {
  metric_name: string;
  value: number;
}

interface HttpClientLike {
  get<T>(url: string): Promise<T>;
  post<T>(url: string, body: unknown): Promise<T>;
}

export class TelemetryService {
  constructor(private readonly http: HttpClientLike) {}

  async listMetrics(): Promise<MetricPoint[]> {
    try {
      return await this.http.get<MetricPoint[]>('/api/v1/metrics');
    } catch {
      return [];
    }
  }

  async submitMetric(point: MetricPoint): Promise<void> {
    try {
      await this.http.post('/api/v1/metrics', point);
    } catch {
      throw new Error('metric_submit_failed');
    }
  }

  async checkSession(): Promise<unknown> {
    try {
      return await this.http.get('/api/v1/session');
    } catch {
      return null;
    }
  }

  // Seeded 404: endpoint does not exist in api-go
  async loadRollup(): Promise<unknown> {
    try {
      return await this.http.get('/api/v1/metrics/nonexistent-rollup');
    } catch {
      return null;
    }
  }
}
