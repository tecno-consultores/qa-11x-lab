terraform {
  required_version = ">= 1.13"
}

variable "vpc_cidr" {
  type        = string
  description = "Private RFC1918 CIDR block"
  default     = "10.20.0.0/16"
}

locals {
  service_name = "qa11x-compliant-iac"
  encrypted    = true
}

output "service_name" {
  value = local.service_name
}
