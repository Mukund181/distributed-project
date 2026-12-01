variable "aws_region" {
  description = "AWS region for all Loop resources."
  type        = string
  default     = "ap-south-1"
}

variable "aws_access_key" {
  description = "AWS access key used by Terraform."
  type        = string
  sensitive   = true
}

variable "aws_secret_key" {
  description = "AWS secret key used by Terraform."
  type        = string
  sensitive   = true
}

variable "aws_session_token" {
  description = "Optional session token when temporary AWS credentials are used."
  type        = string
  sensitive   = true
  default     = null
  nullable    = true
}

variable "instance_type" {
  description = "EC2 instance type used by all three service nodes."
  type        = string
  default     = "t3.small"
}

variable "cloudinary_cloud_name" {
  type      = string
  sensitive = true
}

variable "cloudinary_api_key" {
  type      = string
  sensitive = true
}

variable "cloudinary_api_secret" {
  type      = string
  sensitive = true
}

variable "project_name" {
  type    = string
  default = "loop"
}

variable "environment" {
  type    = string
  default = "prod"
}

variable "vpc_cidr" {
  type    = string
  default = "10.42.0.0/16"
}

variable "image_tag" {
  type    = string
  default = "latest"
}

variable "dockerhub_username" {
  description = "Docker Hub username for pushing images."
  type        = string
  sensitive   = true
}

variable "dockerhub_token" {
  description = "Docker Hub personal access token (Read/Write)."
  type        = string
  sensitive   = true
}
