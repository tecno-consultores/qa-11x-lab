package main

import rego.v1

deny contains msg if {
  some resource in input.resource.aws_security_group
  some block in resource
  some ingress in block.ingress
  "0.0.0.0/0" in ingress.cidr_blocks
  msg := "Unrestricted 0.0.0.0/0 ingress is forbidden"
}
