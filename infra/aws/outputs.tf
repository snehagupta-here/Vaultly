output "api_url" { value = "http://${aws_lb.api.dns_name}/api/v1" }
output "cloudfront_url" { value = "https://${aws_cloudfront_distribution.web.domain_name}" }
output "ecr_repository" { value = aws_ecr_repository.api.repository_url }
output "frontend_bucket" { value = aws_s3_bucket.web.bucket }
output "secret_arn" { value = aws_secretsmanager_secret.app.arn }
