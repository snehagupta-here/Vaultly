variable "region" { type = string default = "ap-south-1" }
variable "project" { type = string default = "vaultly" }
variable "api_image" { type = string description = "ECR image URI including tag" }
variable "web_origin" { type = string description = "CloudFront or custom frontend origin" }
variable "db_name" { type = string default = "vaultly" }
variable "db_username" { type = string default = "vaultly" }
