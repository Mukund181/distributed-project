data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"]
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

data "aws_caller_identity" "current" {}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "all_viewer" {
  name = "Managed-AllViewer"
}

locals {
  name = "${var.project_name}-${var.environment}"
  services = {
    identity-wallet = { port = 4001, priority = 10, paths = ["/api/auth*", "/api/wallet*", "/rpc*"] }
    media           = { port = 4002, priority = 20, paths = ["/api/streams*", "/api/media*"] }
    realtime        = { port = 4003, priority = 30, paths = ["/api/chat*", "/socket.io*", "/internal/beacon*"] }
  }
  secrets = {
    jwt-secret           = substr(sha512("${var.aws_secret_key}:${aws_vpc.main.id}:jwt"), 0, 64)
    internal-service-key = substr(sha512("${var.aws_secret_key}:${aws_vpc.main.id}:internal-service"), 0, 64)
    turn-secret          = substr(sha512("${var.aws_secret_key}:${aws_vpc.main.id}:turn"), 0, 64)
    cloudinary-cloud     = var.cloudinary_cloud_name
    cloudinary-key       = var.cloudinary_api_key
    cloudinary-secret    = var.cloudinary_api_secret
  }
  secret_names = toset(keys(local.secrets))

  # Docker Hub image names: <username>/loop-<service>:<tag>
  image_repositories = merge(
    { for key, _ in local.services : key => "${var.dockerhub_username}/loop-${key}" },
    { frontend = "${var.dockerhub_username}/loop-frontend" },
  )

}

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "${local.name}-vpc" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "${local.name}-igw" }
}

resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.main.id
  cidr_block              = cidrsubnet(var.vpc_cidr, 8, count.index)
  availability_zone       = data.aws_availability_zones.available.names[count.index]
  map_public_ip_on_launch = true
  tags = {
    Name = "${local.name}-public-${count.index + 1}"
    Tier = "public"
  }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
  tags = { Name = "${local.name}-public" }
}

resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "alb" {
  name        = "${local.name}-alb"
  description = "Public HTTP entry point"
  vpc_id      = aws_vpc.main.id
  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { Name = "${local.name}-alb" }
}

resource "aws_security_group" "services" {
  name        = "${local.name}-services"
  description = "Only the ALB and Ansible may reach service nodes"
  vpc_id      = aws_vpc.main.id
  dynamic "ingress" {
    for_each = local.services
    content {
      description     = ingress.key
      from_port       = ingress.value.port
      to_port         = ingress.value.port
      protocol        = "tcp"
      security_groups = [aws_security_group.alb.id]
    }
  }
  ingress {
    description     = "Frontend hosted with the media node"
    from_port       = 3000
    to_port         = 3000
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }
  ingress {
    description = "MongoDB replica-set traffic between service nodes"
    from_port   = 27017
    to_port     = 27017
    protocol    = "tcp"
    self        = true
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { Name = "${local.name}-services" }
}

resource "aws_security_group" "turn" {
  name        = "${local.name}-turn"
  description = "Authenticated WebRTC relay on the realtime node"
  vpc_id      = aws_vpc.main.id
  ingress {
    description = "TURN over UDP"
    from_port   = 3478
    to_port     = 3478
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "TURN over TCP for clients that block UDP"
    from_port   = 3478
    to_port     = 3478
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "WebRTC relay allocations"
    from_port   = 49160
    to_port     = 49200
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { Name = "${local.name}-turn" }
}

resource "aws_lb" "api" {
  name               = substr("${local.name}-api", 0, 32)
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = aws_subnet.public[*].id
  tags               = { Name = "${local.name}-api" }
}

resource "aws_lb_target_group" "service" {
  for_each             = local.services
  name                 = substr("${local.name}-${each.key}", 0, 32)
  port                 = each.value.port
  protocol             = "HTTP"
  vpc_id               = aws_vpc.main.id
  deregistration_delay = 20
  health_check {
    enabled             = true
    path                = "/health"
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
  stickiness {
    type            = "lb_cookie"
    enabled         = each.key == "realtime"
    cookie_duration = 3600
  }
  tags = { Service = each.key }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.api.arn
  port              = 80
  protocol          = "HTTP"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.frontend.arn
  }
}

resource "aws_lb_target_group" "frontend" {
  name                 = substr("${local.name}-frontend", 0, 32)
  port                 = 3000
  protocol             = "HTTP"
  vpc_id               = aws_vpc.main.id
  deregistration_delay = 20

  health_check {
    enabled             = true
    path                = "/"
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  tags = { Service = "frontend" }
}

resource "aws_lb_listener_rule" "service" {
  for_each     = local.services
  listener_arn = aws_lb_listener.http.arn
  priority     = each.value.priority
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.service[each.key].arn
  }
  condition {
    path_pattern { values = each.value.paths }
  }
}

resource "aws_cloudfront_distribution" "app" {
  enabled         = true
  is_ipv6_enabled = true
  comment         = "${local.name} secure app entry point"
  price_class     = "PriceClass_100"

  origin {
    domain_name = aws_lb.api.dns_name
    origin_id   = "${local.name}-alb"

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id       = "${local.name}-alb"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }

  depends_on = [aws_lb_listener.http]
}

resource "aws_ssm_parameter" "secret" {
  for_each = local.secret_names
  name     = "/${var.project_name}/${var.environment}/${each.key}"
  type     = "SecureString"
  value    = local.secrets[each.key]
}

resource "aws_iam_role" "ec2" {
  name = "${local.name}-ec2"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.ec2.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_s3_bucket" "ansible_transfer" {
  bucket        = "${local.name}-${data.aws_caller_identity.current.account_id}-ansible"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "ansible_transfer" {
  bucket                  = aws_s3_bucket.ansible_transfer.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "ansible_transfer" {
  bucket = aws_s3_bucket.ansible_transfer.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_iam_role_policy" "ansible_transfer" {
  name = "ansible-ssm-transfer"
  role = aws_iam_role.ec2.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetBucketLocation", "s3:ListBucket"]
        Resource = aws_s3_bucket.ansible_transfer.arn
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.ansible_transfer.arn}/*"
      },
    ]
  })
}

resource "aws_iam_role_policy" "parameters" {
  name = "read-loop-parameters"
  role = aws_iam_role.ec2.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["ssm:GetParameter", "ssm:GetParameters"]
      Resource = [for value in aws_ssm_parameter.secret : value.arn]
    }]
  })
}

resource "aws_iam_instance_profile" "ec2" {
  name = "${local.name}-ec2"
  role = aws_iam_role.ec2.name
}

resource "aws_launch_template" "service" {
  for_each               = local.services
  name_prefix            = "${local.name}-${each.key}-"
  image_id               = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  update_default_version = true
  iam_instance_profile { name = aws_iam_instance_profile.ec2.name }
  network_interfaces {
    associate_public_ip_address = true
    security_groups             = concat([aws_security_group.services.id], each.key == "realtime" ? [aws_security_group.turn.id] : [])
  }
  block_device_mappings {
    device_name = data.aws_ami.ubuntu.root_device_name
    ebs {
      volume_size           = 16
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }
  user_data = base64encode(templatefile("${path.module}/templates/bootstrap.sh.tftpl", { service = each.key }))
  tag_specifications {
    resource_type = "instance"
    tags = {
      Name        = "${local.name}-${each.key}"
      Service     = each.key
      AnsibleRole = each.key
    }
  }
  lifecycle { create_before_destroy = true }
}

resource "aws_autoscaling_group" "service" {
  for_each            = local.services
  name                = "${local.name}-${each.key}"
  min_size            = 1
  desired_capacity    = 1
  max_size            = 1
  vpc_zone_identifier = aws_subnet.public[*].id
  target_group_arns = each.key == "media" ? [
    aws_lb_target_group.service[each.key].arn,
    aws_lb_target_group.frontend.arn,
  ] : [aws_lb_target_group.service[each.key].arn]
  health_check_type         = "ELB"
  health_check_grace_period = 1800
  launch_template {
    id      = aws_launch_template.service[each.key].id
    version = "$Latest"
  }
  instance_refresh {
    strategy = "Rolling"
    preferences { min_healthy_percentage = 0 }
    triggers = ["tag"]
  }
  dynamic "tag" {
    for_each = { Name = "${local.name}-${each.key}", Project = var.project_name, Service = each.key, Environment = var.environment }
    content {
      key                 = tag.key
      value               = tag.value
      propagate_at_launch = true
    }
  }
}

data "aws_instances" "service" {
  for_each = local.services

  instance_state_names = ["running"]

  filter {
    name   = "tag:Project"
    values = [var.project_name]
  }

  filter {
    name   = "tag:Environment"
    values = [var.environment]
  }

  filter {
    name   = "tag:Service"
    values = [each.key]
  }

  depends_on = [aws_autoscaling_group.service]
}
