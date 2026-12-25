run "validates_default_service_name" {
  command = plan

  assert {
    condition     = output.service_name == "qa11x-compliant-iac"
    error_message = "Expected compliant service name output"
  }
}
