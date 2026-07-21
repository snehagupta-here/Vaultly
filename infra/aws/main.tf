terraform {
  required_version = ">= 1.7"
  required_providers { aws = { source = "hashicorp/aws", version = "~> 5.0" } }
}
provider "aws" { region = var.region }
data "aws_vpc" "default" { default = true }
data "aws_subnets" "default" { filter { name = "vpc-id" values = [data.aws_vpc.default.id] } }

data "aws_iam_policy_document" "ecs_assume" { statement { actions=["sts:AssumeRole"] principals { type="Service" identifiers=["ecs-tasks.amazonaws.com"] } } }
resource "aws_iam_role" "ecs_execution" { name="${var.project}-ecs-execution" assume_role_policy=data.aws_iam_policy_document.ecs_assume.json }
resource "aws_iam_role_policy_attachment" "ecs_execution" { role=aws_iam_role.ecs_execution.name policy_arn="arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy" }
resource "aws_iam_policy" "secrets" { name="${var.project}-secrets-read" policy=jsonencode({Version="2012-10-17",Statement=[{Effect="Allow",Action=["secretsmanager:GetSecretValue"],Resource=[aws_secretsmanager_secret.app.arn]}]}) }
resource "aws_iam_role_policy_attachment" "secrets" { role=aws_iam_role.ecs_execution.name policy_arn=aws_iam_policy.secrets.arn }
resource "aws_iam_role" "ecs_task" { name="${var.project}-ecs-task" assume_role_policy=data.aws_iam_policy_document.ecs_assume.json }

resource "aws_ecr_repository" "api" { name="${var.project}-api" image_scanning_configuration { scan_on_push=true } }
resource "aws_ecs_cluster" "main" { name="${var.project}-cluster" setting { name="containerInsights" value="enabled" } }
resource "aws_cloudwatch_log_group" "api" { name="/ecs/${var.project}/api" retention_in_days=30 }
resource "aws_cloudwatch_log_group" "worker" { name="/ecs/${var.project}/worker" retention_in_days=30 }
resource "aws_secretsmanager_secret" "app" { name="${var.project}/application" description="JSON keys: DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET" }

resource "aws_security_group" "alb" { name="${var.project}-alb" vpc_id=data.aws_vpc.default.id ingress { from_port=80 to_port=80 protocol="tcp" cidr_blocks=["0.0.0.0/0"] } egress { from_port=0 to_port=0 protocol="-1" cidr_blocks=["0.0.0.0/0"] } }
resource "aws_security_group" "app" { name="${var.project}-app" vpc_id=data.aws_vpc.default.id ingress { from_port=4000 to_port=4000 protocol="tcp" security_groups=[aws_security_group.alb.id] } egress { from_port=0 to_port=0 protocol="-1" cidr_blocks=["0.0.0.0/0"] } }
resource "aws_security_group" "data" { name="${var.project}-data" vpc_id=data.aws_vpc.default.id ingress { from_port=5432 to_port=5432 protocol="tcp" security_groups=[aws_security_group.app.id] } ingress { from_port=6379 to_port=6379 protocol="tcp" security_groups=[aws_security_group.app.id] } egress { from_port=0 to_port=0 protocol="-1" cidr_blocks=["0.0.0.0/0"] } }

resource "aws_db_subnet_group" "main" { name="${var.project}-db" subnet_ids=data.aws_subnets.default.ids }
resource "aws_db_instance" "postgres" {
  identifier="${var.project}-postgres" engine="postgres" engine_version="16.3" instance_class="db.t4g.micro"
  allocated_storage=20 max_allocated_storage=100 db_name=var.db_name username=var.db_username manage_master_user_password=true
  db_subnet_group_name=aws_db_subnet_group.main.name vpc_security_group_ids=[aws_security_group.data.id]
  publicly_accessible=false skip_final_snapshot=true backup_retention_period=7 storage_encrypted=true
}
resource "aws_elasticache_subnet_group" "main" { name="${var.project}-redis" subnet_ids=data.aws_subnets.default.ids }
resource "aws_elasticache_cluster" "redis" { cluster_id="${var.project}-redis" engine="redis" node_type="cache.t4g.micro" num_cache_nodes=1 parameter_group_name="default.redis7" port=6379 subnet_group_name=aws_elasticache_subnet_group.main.name security_group_ids=[aws_security_group.data.id] }

resource "aws_lb" "api" { name="${var.project}-alb" internal=false load_balancer_type="application" security_groups=[aws_security_group.alb.id] subnets=data.aws_subnets.default.ids }
resource "aws_lb_target_group" "api" { name="${var.project}-api" port=4000 protocol="HTTP" vpc_id=data.aws_vpc.default.id target_type="ip" health_check { path="/api/v1/health" matcher="200" interval=30 } }
resource "aws_lb_listener" "http" { load_balancer_arn=aws_lb.api.arn port=80 protocol="HTTP" default_action { type="forward" target_group_arn=aws_lb_target_group.api.arn } }

locals {
  common_env=[
    {name="NODE_ENV",value="production"},{name="PORT",value="4000"},{name="WEB_ORIGIN",value=var.web_origin},
    {name="REDIS_URL",value="redis://${aws_elasticache_cluster.redis.cache_nodes[0].address}:6379"},
    {name="HIBP_BASE_URL",value="https://api.pwnedpasswords.com"},{name="HIBP_REQUESTS_PER_SECOND",value="5"}
  ]
  common_secrets=[
    {name="DATABASE_URL",valueFrom="${aws_secretsmanager_secret.app.arn}:DATABASE_URL::"},
    {name="JWT_ACCESS_SECRET",valueFrom="${aws_secretsmanager_secret.app.arn}:JWT_ACCESS_SECRET::"},
    {name="JWT_REFRESH_SECRET",valueFrom="${aws_secretsmanager_secret.app.arn}:JWT_REFRESH_SECRET::"},
    {name="RAZORPAY_KEY_ID",valueFrom="${aws_secretsmanager_secret.app.arn}:RAZORPAY_KEY_ID::"},
    {name="RAZORPAY_KEY_SECRET",valueFrom="${aws_secretsmanager_secret.app.arn}:RAZORPAY_KEY_SECRET::"},
    {name="RAZORPAY_WEBHOOK_SECRET",valueFrom="${aws_secretsmanager_secret.app.arn}:RAZORPAY_WEBHOOK_SECRET::"}
  ]
}
resource "aws_ecs_task_definition" "api" { family="${var.project}-api" network_mode="awsvpc" requires_compatibilities=["FARGATE"] cpu="512" memory="1024" execution_role_arn=aws_iam_role.ecs_execution.arn task_role_arn=aws_iam_role.ecs_task.arn container_definitions=jsonencode([{name="api",image=var.api_image,essential=true,portMappings=[{containerPort=4000,protocol="tcp"}],environment=local.common_env,secrets=local.common_secrets,logConfiguration={logDriver="awslogs",options={"awslogs-group"=aws_cloudwatch_log_group.api.name,"awslogs-region"=var.region,"awslogs-stream-prefix"="api"}}}]) }
resource "aws_ecs_task_definition" "worker" { family="${var.project}-worker" network_mode="awsvpc" requires_compatibilities=["FARGATE"] cpu="512" memory="1024" execution_role_arn=aws_iam_role.ecs_execution.arn task_role_arn=aws_iam_role.ecs_task.arn container_definitions=jsonencode([{name="worker",image=var.api_image,essential=true,command=["node","apps/api/dist/worker.js"],environment=local.common_env,secrets=local.common_secrets,logConfiguration={logDriver="awslogs",options={"awslogs-group"=aws_cloudwatch_log_group.worker.name,"awslogs-region"=var.region,"awslogs-stream-prefix"="worker"}}}]) }
resource "aws_ecs_service" "api" { name="${var.project}-api" cluster=aws_ecs_cluster.main.id task_definition=aws_ecs_task_definition.api.arn desired_count=1 launch_type="FARGATE" network_configuration { subnets=data.aws_subnets.default.ids security_groups=[aws_security_group.app.id] assign_public_ip=true } load_balancer { target_group_arn=aws_lb_target_group.api.arn container_name="api" container_port=4000 } depends_on=[aws_lb_listener.http] }
resource "aws_ecs_service" "worker" { name="${var.project}-worker" cluster=aws_ecs_cluster.main.id task_definition=aws_ecs_task_definition.worker.arn desired_count=1 launch_type="FARGATE" network_configuration { subnets=data.aws_subnets.default.ids security_groups=[aws_security_group.app.id] assign_public_ip=true } }

resource "aws_s3_bucket" "web" { bucket="${var.project}-web-${data.aws_vpc.default.owner_id}" }
resource "aws_s3_bucket_public_access_block" "web" { bucket=aws_s3_bucket.web.id block_public_acls=true block_public_policy=true ignore_public_acls=true restrict_public_buckets=true }
resource "aws_cloudfront_origin_access_control" "web" { name="${var.project}-web" origin_access_control_origin_type="s3" signing_behavior="always" signing_protocol="sigv4" }
resource "aws_cloudfront_distribution" "web" { enabled=true default_root_object="index.html" origin { domain_name=aws_s3_bucket.web.bucket_regional_domain_name origin_id="web" origin_access_control_id=aws_cloudfront_origin_access_control.web.id } default_cache_behavior { target_origin_id="web" viewer_protocol_policy="redirect-to-https" allowed_methods=["GET","HEAD","OPTIONS"] cached_methods=["GET","HEAD"] forwarded_values { query_string=false cookies { forward="none" } } } custom_error_response { error_code=403 response_code=200 response_page_path="/index.html" } restrictions { geo_restriction { restriction_type="none" } } viewer_certificate { cloudfront_default_certificate=true } }
data "aws_iam_policy_document" "web" { statement { actions=["s3:GetObject"] resources=["${aws_s3_bucket.web.arn}/*"] principals { type="Service" identifiers=["cloudfront.amazonaws.com"] } condition { test="StringEquals" variable="AWS:SourceArn" values=[aws_cloudfront_distribution.web.arn] } } }
resource "aws_s3_bucket_policy" "web" { bucket=aws_s3_bucket.web.id policy=data.aws_iam_policy_document.web.json }
