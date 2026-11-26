variable "environment" {
  type = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be dev, staging, or prod."
  }
}
variable "aws_region"           { default = "af-south-1" }   # Cape Town: closest AWS region; check data-residency law
variable "vpc_cidr"             { default = "10.0.0.0/16" }
variable "private_subnet_cidrs" { default = ["10.0.1.0/24", "10.0.2.0/24"] }
variable "public_subnet_cidrs"  { default = ["10.0.101.0/24", "10.0.102.0/24"] }
variable "availability_zones"   { default = ["af-south-1a", "af-south-1b"] }
variable "kafka_version"        { default = "3.7.x.kraft" }
variable "kafka_broker_instance_type" { default = "kafka.m5.large" }
variable "postgres_instance_class"    { default = "db.t3.medium" }
variable "db_username" {
  type      = string
  sensitive = true
}
variable "db_password" {
  type      = string
  sensitive = true
}
variable "acm_certificate_arn" { type = string }
