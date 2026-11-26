# AWS MSK: FinSync v2 async transactional event bus
# Core topics: payment.request.*, delivery.order.*, ledger.posting.*, tax.invoice.*, reconciliation.*
variable "environment" {}
variable "vpc_id" {}
variable "vpc_cidr" {}
variable "private_subnet_ids" { type = list(string) }
variable "kafka_version" {}
variable "broker_instance_type" {}

resource "aws_security_group" "msk" {
  name   = "finsync-${var.environment}-msk"
  vpc_id = var.vpc_id
  ingress {
    description = "Kafka TLS, VPC-internal only"
    from_port   = 9094
    to_port     = 9094
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
resource "aws_msk_cluster" "this" {
  cluster_name           = "finsync-${var.environment}"
  kafka_version          = var.kafka_version
  number_of_broker_nodes = 2   # use 3 across AZs for prod HA
  broker_node_group_info {
    instance_type   = var.broker_instance_type
    client_subnets  = var.private_subnet_ids
    security_groups = [aws_security_group.msk.id]
    storage_info { ebs_storage_info { volume_size = 100 } }
  }
  encryption_info {
    encryption_in_transit {
      client_broker = "TLS"
      in_cluster    = true
    }
  }
}
output "bootstrap_brokers_tls" {
  value     = aws_msk_cluster.this.bootstrap_brokers_tls
  sensitive = true
}
