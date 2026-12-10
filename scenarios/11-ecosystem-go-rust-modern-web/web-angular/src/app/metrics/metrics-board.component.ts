import { TelemetryService, type MetricPoint } from '../services/telemetry.service';

export class MetricsBoardComponent {
  readonly title = 'Telemetry Board';
  metrics: MetricPoint[] = [];

  constructor(private readonly telemetry: TelemetryService) {}

  async init(): Promise<void> {
    this.metrics = await this.telemetry.listMetrics();
  }
}
