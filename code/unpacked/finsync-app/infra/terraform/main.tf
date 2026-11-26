# FinSync root config. Rule: nothing is internet-facing except the API Gateway/ALB; services live in private subnets.
terraform {
  required_version = ">= 1.8"
  required_providers { aws = { source = "hashicorp/aws", version = "~> 5.60" } }
  backend "s3" {
    bucket  = "finsync-tfstate"
    key     = "finsync/terraform.tfstate"
    region  = "af-south-1"
    encrypt = true
  }
}
provider "aws" { region = var.aws_region }

module "vpc" {
  source               = "./modules/vpc"
  environment          = var.environment
  vpc_cidr             = var.vpc_cidr
  private_subnet_cidrs = var.private_subnet_cidrs
  public_subnet_cidrs  = var.public_subnet_cidrs
  availability_zones   = var.availability_zones
}
module "kafka" {
  source               = "./modules/kafka"
  environment          = var.environment
  vpc_id               = module.vpc.vpc_id
  vpc_cidr             = var.vpc_cidr
  private_subnet_ids   = module.vpc.private_subnet_ids
  kafka_version        = var.kafka_version
  broker_instance_type = var.kafka_broker_instance_type
}
module "postgres" {
  source             = "./modules/postgres"
  environment        = var.environment
  vpc_id             = module.vpc.vpc_id
  vpc_cidr           = var.vpc_cidr
  private_subnet_ids = module.vpc.private_subnet_ids
  db_instance_class  = var.postgres_instance_class
  db_username        = var.db_username
  db_password        = var.db_password
}
module "api_gateway" {
  source            = "./modules/api-gateway"
  environment       = var.environment
  vpc_id            = module.vpc.vpc_id
  public_subnet_ids = module.vpc.public_subnet_ids
  certificate_arn   = var.acm_certificate_arn
}
