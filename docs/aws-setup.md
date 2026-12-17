# AWS Setup & Security Guide

## 1. Account Ownership & Identity
- Use a dedicated AWS account for the hackathon team (never share the root user or long-lived root access keys).
- Enable **AWS IAM Identity Center (SSO)** so each teammate logs in with an individual identity and receives short-lived temporary credentials (`aws sso login`).
- Default region: **`ap-south-1` (Mumbai)** (configurable via `AWS_REGION` and `infra/samconfig.toml`).

## 2. Local Development vs. Cloud Credentials
- **Local Docker Development**:
  - Uses `dynamodb-local` (`DYNAMODB_ENDPOINT=http://dynamodb-local:8000`) and dummy credentials (`AWS_ACCESS_KEY_ID=local`, `AWS_SECRET_ACCESS_KEY=local`).
  - Zero real AWS credentials are required to run `docker compose up`.
- **AWS Cloud Deployment**:
  - Lambda uses its least-privilege **IAM execution role** defined in `infra/template.yaml` (scoped strictly to the 6 table ARNs/GSIs, `Operations` stream ARN, and Cognito User Pool ARN).
  - Do **not** set `DYNAMODB_ENDPOINT`, `AWS_ACCESS_KEY_ID`, or `AWS_SECRET_ACCESS_KEY` inside deployed Lambda environment variables.

## 3. CLI Prerequisites (On Your Machine)
1. Install **AWS CLI v2** (`aws --version`).
2. Install **AWS SAM CLI** (`sam --version`).
3. Authenticate locally (`aws sso login` or `aws configure --profile blanket-run-dev`) and verify account identity before deploying:
   ```powershell
   aws sts get-caller-identity
   ```

## 4. Billing Alerts & Cost Guardrails
- Configure an **AWS Budgets** low-threshold alert (e.g., `$5` and `$15` monthly alerts) in the AWS Billing console on day 1.
- All DynamoDB tables in `infra/template.yaml` use **`PAY_PER_REQUEST`** and CloudWatch LogGroups use **14-day retention**.

## 5. Deployment Procedure (SAM + Cognito + Amplify Hosting)
1. Build and deploy the SAM stack from `infra/`:
   ```powershell
   Set-Location infra
   sam validate --lint
   sam build
   sam deploy --guided
   ```
2. Note the stack outputs (`ApiUrl`, `CognitoUserPoolId`, `CognitoClientId`).
3. Create your initial Admin user in Cognito and add them to the `ADMIN` group:
   ```powershell
   aws cognito-idp admin-create-user --user-pool-id <CognitoUserPoolId> --username admin@example.com --user-attributes Name=email,Value=admin@example.com
   aws cognito-idp admin-add-user-to-group --user-pool-id <CognitoUserPoolId> --username admin@example.com --group-name ADMIN
   ```
4. Connect the GitHub repository in **AWS Amplify Hosting** (which reads `amplify.yml` with `appRoot: frontend`), and set Amplify environment variables:
   - `VITE_API_BASE_URL=<ApiUrl>/api/v1`
   - `VITE_AUTH_MODE=cognito`
   - `VITE_COGNITO_REGION=ap-south-1`
   - `VITE_COGNITO_CLIENT_ID=<CognitoClientId>`
5. Re-deploy SAM with `AllowedOrigin=https://<your-amplify-domain>` so API Gateway HTTP API and Express CORS allow your Amplify URL.
6. After hackathon judging ends, run `sam delete` in `infra/` and remove the Amplify app to avoid ongoing charges.
