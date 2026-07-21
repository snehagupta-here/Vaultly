# AWS Deployment

The production topology uses:

- React static assets: S3 + CloudFront
- NestJS API and BullMQ worker: separate ECS Fargate services using the same API image
- PostgreSQL: RDS
- Redis/BullMQ: ElastiCache for Redis
- Images: ECR
- Runtime secrets: Secrets Manager
- Logs and alarms: CloudWatch

## Deployment sequence

1. Create infrastructure with Terraform.
2. Build and push the API image to ECR.
3. Build the React app with the public API URL and upload `apps/web/dist` to S3.
4. Store `DATABASE_URL`, JWT secrets and payment secrets in Secrets Manager.
5. Run `prisma migrate deploy` as an ECS one-off task before the first service rollout.
6. Deploy one API service and one worker service.
7. Add CloudWatch alarms for API 5xx, worker restarts, Redis pressure, RDS storage and dead-letter job count.

The included Terraform is a baseline and intentionally leaves DNS, ACM certificate validation, WAF rules and organization-specific network policy as deployment inputs.
