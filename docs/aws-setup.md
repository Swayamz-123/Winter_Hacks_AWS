# AWS Setup & Security Guide

## 1. Account Ownership & Identity
- Use a dedicated AWS account for the hackathon team (never share the root user or long-lived root access keys).
- Enable **AWS IAM Identity Center (SSO)** so each teammate logs in with an individual identity and receives short-lived temporary credentials (`aws sso login`).
- Default region: **`ap-south-1` (Mumbai)** (configurable via `AWS_REGION`).

## 2. Local Development vs. Cloud Credentials
- **Local Docker Development**:
  - Uses `dynamodb-local` (`DYNAMODB_ENDPOINT=http://dynamodb-local:8000`) and dummy credentials (`AWS_ACCESS_KEY_ID=local`, `AWS_SECRET_ACCESS_KEY=local`).
  - Zero real AWS credentials are required to run `docker compose up`.
- **AWS Cloud Deployment**:
  - Lambda uses its least-privilege **IAM execution role** (scoped strictly to the six Blanket Run DynamoDB tables/GSIs and CloudWatch Logs).
  - Do **not** set `DYNAMODB_ENDPOINT`, `AWS_ACCESS_KEY_ID`, or `AWS_SECRET_ACCESS_KEY` inside deployed Lambda environment variables.

## 3. Billing Alerts & Guardrails
- Configure an **AWS Budgets** zero-spend / low-threshold alert (e.g., `$5` and `$15` monthly alerts) in the AWS Billing console on day 1.
- Use DynamoDB **On-Demand (`PAY_PER_REQUEST`)** billing mode for hackathon predictability so idle tables incur minimal cost.

## 4. Deployment Procedure (Phase 4)
1. Confirm active AWS identity before any deploy:
   ```powershell
   aws sts get-caller-identity
   ```
2. Build and deploy backend SAM stack (only after verifying the target account):
   ```powershell
   sam build
   sam deploy --guided
   ```
3. Configure **AWS Amplify Hosting** pointing to `frontend/` in the monorepo with `VITE_API_BASE_URL` and Cognito environment variables.
