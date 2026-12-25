resource "aws_security_group" "insecure_ingress" {
  name = "trap-open-ingress"
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_ebs_volume" "unencrypted_trap" {
  availability_zone = "us-east-1a"
  size              = 20
  encrypted         = false
}
