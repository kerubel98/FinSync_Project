variable "environment" {}
variable "vpc_id" {}
variable "vpc_cidr" {}
variable "private_subnet_ids" { type = list(string) }
variable "db_instance_class" {}
variable "db_username" { sensitive = true }
variable "db_password" { sensitive = true }

resource "aws_db_subnet_group" "this" {
  name       = "finsync-${var.environment}"
  subnet_ids = var.private_subnet_ids
}
resource "aws_security_group" "rds" {
  name   = "finsync-${var.environment}-rds"
  vpc_id = var.vpc_id
  ingress {
    description = "PostgreSQL, VPC-internal only"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }
}
resource "aws_db_instance" "this" {
  identifier             = "finsync-${var.environment}"
  engine                 = "postgres"
  engine_version         = "16"
  instance_class         = var.db_instance_class
  allocated_storage      = 50
  db_name                = "finsync"
  username               = var.db_username
  password               = var.db_password
  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.rds.id]
  storage_encrypted      = true   # R-03
  backup_retention_period = 7
  deletion_protection    = var.environment == "prod"
  skip_final_snapshot    = var.environment != "prod"
}
output "rds_endpoint" {
  value     = aws_db_instance.this.endpoint
  sensitive = true
}
