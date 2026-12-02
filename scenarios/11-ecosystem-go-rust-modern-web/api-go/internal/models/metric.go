package models

type MetricSample struct {
	MetricName string  `json:"metric_name"`
	Value      float64 `json:"value"`
	RecordedAt string  `json:"recorded_at"`
}
