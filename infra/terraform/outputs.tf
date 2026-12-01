output "alb_dns_name" {
  value = aws_lb.api.dns_name
}

output "api_base_url" {
  value = "http://${aws_lb.api.dns_name}"
}

output "dockerhub_repositories" {
  value     = local.image_repositories
  sensitive = true
}

output "app_url" {
  value = "https://${aws_cloudfront_distribution.app.domain_name}"
}

output "service_public_ips" {
  description = "Current public IPv4 addresses grouped by service for the generated Ansible inventory."
  value = {
    for service, instances in data.aws_instances.service : service => instances.public_ips
  }
}

output "service_private_ips" {
  value = {
    for service, instances in data.aws_instances.service : service => instances.private_ips
  }
}

output "service_instance_ids" {
  value = {
    for service, instances in data.aws_instances.service : service => instances.ids
  }
}

output "aws_region" {
  value = var.aws_region
}

output "image_tag" {
  value = var.image_tag
}

output "ansible_s3_bucket" {
  value = aws_s3_bucket.ansible_transfer.id
}

output "parameter_prefix" {
  value = "/${var.project_name}/${var.environment}"
}

output "project_name" {
  value = var.project_name
}

output "environment" {
  value = var.environment
}
