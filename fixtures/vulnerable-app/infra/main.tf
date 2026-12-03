resource "aws_kms_key" "envelope" {
  description              = "Wraps customer data keys"
  customer_master_key_spec = "RSA_2048" # pqe-expect: rsa@critical
  key_usage                = "ENCRYPT_DECRYPT"
}

resource "aws_kms_key" "signing" {
  description              = "Signs release artifacts"
  customer_master_key_spec = "ECC_NIST_P256" # pqe-expect: ecdsa@high
  key_usage                = "SIGN_VERIFY"
}

resource "tls_private_key" "bastion" {
  algorithm = "RSA" # pqe-expect: rsa@high
  rsa_bits  = 4096
}

resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-2016-08" # pqe-expect: tls-legacy@critical
  certificate_arn   = aws_acm_certificate.main.arn
}
