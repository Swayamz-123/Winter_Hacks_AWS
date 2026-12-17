# Teammate AWS Deployment Guide — Blanket Run

This guide is for teammates who already have **IAM access** to the team AWS account and want to build, test, and deploy changes safely without breaking the shared live environment.

For **local Docker development** (no AWS credentials needed), see [start.md](../start.md).

---

## 1. Shared Live Environment (Do Not Recreate)

The shared `dev` environment is already deployed in **`ap-south-1` (Mumbai)**:

| Resource | Value |
| :--- | :--- |
| **AWS Region** | `ap-south-1` |
| **SAM / CloudFormation Stack** | `blanket-run-dev` |
| **Live Frontend (Amplify)** | `https://winter-hacks-aws.amplify.app` |
| **Live Backend API (API Gateway)** | `https://j5yt7kfhf2.execute-api.ap-south-1.amazonaws.com` |
| **Cognito User Pool ID** | `ap-south-1_XWWZQdaLu` |
| **Cognito App Client ID** | `2umg9v5b4glp8ek6lvs25glgq9` |

> **Important:** Do **not** run `sam delete` on `blanket-run-dev`, and do **not** edit DynamoDB tables, Cognito settings, or IAM roles manually in the AWS Console—all backend infrastructure is managed in [`infra/template.yaml`](../infra/template.yaml).

---

## 2. One-Time CLI Setup (Per Teammate)

### Step 1: Install AWS CLI v2 and AWS SAM CLI

**Windows (PowerShell):**

```powershell
winget install Amazon.AWSCLI
winget install Amazon.SAM-CLI
```

**macOS (Homebrew):**

```bash
brew install awscli aws-sam-cli
```

After installing on Windows, **close and reopen your terminal** so `aws` and `sam` are on `PATH`, then verify:

```powershell
aws --version
sam --version
```

> **Windows Tip:** If your `C:` drive has limited free space, SAM builds and Docker images can consume several GB. Keep at least 5+ GB free (or move Docker Desktop's disk image to another drive in Docker Desktop -> Settings -> Resources -> Advanced).

### Step 2: Configure Your Own IAM Credentials

Use your **own** IAM user/SSO credentials (never share root credentials or another teammate's access keys, and never commit keys to Git):

- **If using an IAM User Access Key:**
  1. Sign in to the AWS Console with your IAM user -> click your username (top right) -> **Security credentials** -> **Create access key** -> **Command Line Interface (CLI)**.
  2. Configure the CLI locally:
     ```powershell
     aws configure
     ```
     Enter:
     - **AWS Access Key ID**: `<your key>`
     - **AWS Secret Access Key**: `<your secret>`
     - **Default region name**: `ap-south-1`
     - **Default output format**: `json`

- **If using IAM Identity Center (SSO):**
  ```powershell
  aws configure sso
  aws sso login
  ```

### Step 3: Verify Your Identity

```powershell
aws sts get-caller-identity
```

Confirm the output shows **your IAM user/role ARN** and the **team AWS account** before running any deployment command.

---

## 3. Pre-Deploy Checks (Required Before Every Push or Deploy)

Always verify locally in Docker before deploying to AWS:

```powershell
docker compose up -d
docker compose exec -T backend npm run lint
docker compose exec -T backend npm run typecheck
docker compose exec -T backend npm test
docker compose exec -T backend npm run build
docker compose exec -T frontend npm run lint
docker compose exec -T frontend npm run build
```

All 29 backend tests, typechecks, linters, and frontend Vite build must pass with zero errors.

---

## 4. Deploying Frontend Changes (AWS Amplify Hosting)

Amplify Hosting is connected to GitHub (`main` branch, configured via [`amplify.yml`](../amplify.yml) with `appRoot: frontend`).

1. Work on your feature branch (never directly on `main`).
2. Run the frontend checks above (`npm run lint` and `npm run build`).
3. Push your branch, open a Pull Request into `main`, and merge once reviewed.
4. Amplify automatically builds and deploys `frontend/dist` in ~30–60 seconds.
5. Open `https://winter-hacks-aws.amplify.app/` and do a **hard refresh** (`Ctrl + Shift + R` on Windows/Linux, `Cmd + Shift + R` on macOS) so the browser loads the new JS bundle instead of a cached tab.

### Amplify Environment Variables (Already Configured)

Do not remove or alter these in Amplify Console -> **Environment variables** unless the SAM stack outputs change:

- `VITE_API_BASE_URL=https://j5yt7kfhf2.execute-api.ap-south-1.amazonaws.com/api/v1`
- `VITE_AUTH_MODE=cognito`
- `VITE_COGNITO_REGION=ap-south-1`
- `VITE_COGNITO_CLIENT_ID=2umg9v5b4glp8ek6lvs25glgq9`

---

## 5. Deploying Backend & AWS Infrastructure Changes (AWS SAM)

Whenever you change files under `backend/src/` or `infra/template.yaml`, deploy via **AWS SAM** from the `infra/` directory.

```powershell
Set-Location infra
sam validate --lint
sam build
sam deploy
```

> **Note on `sam deploy`:**
> - [`infra/samconfig.toml`](../infra/samconfig.toml) is configured with `stack_name = "blanket-run-dev"`, `region = "ap-south-1"`, `confirm_changeset = true`, and `AllowedOrigin=https://winter-hacks-aws.amplify.app`.
> - `sam deploy` will display the CloudFormation changeset and ask **`Deploy this changeset? [y/N]`**. Review the changes (especially ensuring **no DynamoDB tables are being deleted or replaced**!) and type `y` to proceed.
> - Only use `sam deploy --no-confirm-changeset` once you are certain of the template/code diff.
> - Return to repo root afterward (`Set-Location ..`).

### Checking Stack Outputs Anytime

```powershell
aws cloudformation describe-stacks --stack-name blanket-run-dev --region ap-south-1 --query "Stacks[0].Outputs" --output table
```

---

## 6. Post-Deploy Verification Checklist

1. **Check live API + DynamoDB health:**
   ```powershell
   Invoke-RestMethod https://j5yt7kfhf2.execute-api.ap-south-1.amazonaws.com/api/v1/health/db
   ```
   Expected: `status: "healthy"`, `database.status: "connected"`, `endpoint: "aws-managed"`, and all 6 `BlanketRun-dev-*` tables listed.

2. **Check live frontend:**
   - Open `https://winter-hacks-aws.amplify.app/` -> press `Ctrl + Shift + R`.
   - Visit `#/health` to confirm frontend-to-API connectivity.

3. **Tail Lambda logs in CloudWatch (if debugging an API issue):**
   ```powershell
   sam logs --stack-name blanket-run-dev --region ap-south-1 --tail
   ```

---

## 7. Managing App Users & Roles (Cognito)

Instead of running Cognito CLI commands manually, **ADMIN** users can create and assign users directly in the live UI:

1. Sign in as an Admin on `https://winter-hacks-aws.amplify.app/`.
2. Scroll to **Cognito User & Role Management** on the Admin Dashboard (`#/dashboard`).
3. Create accounts for `ADMIN`, `CENTER_MANAGER`, `SHELTER_COORDINATOR`, and `VOLUNTEER`.
   - Cognito password policy: **minimum 8 characters**, including at least **1 uppercase letter**, **1 lowercase letter**, and **1 number**.
4. Use the `+ <email>` quick-pick buttons under **Register Collection Center** / **Register Shelter** to link the new Cognito `sub` IDs to centers and shelters.

---

## 8. Common Issues & Fixes

- **`aws` or `sam` is not recognized after installing:**
  Close and reopen PowerShell/VS Code terminal so the updated `PATH` loads.
- **CORS error on `https://winter-hacks-aws.amplify.app` after a SAM deploy:**
  Ensure `AllowedOrigin` was not overridden to `http://localhost:5173`. Re-deploy with:
  ```powershell
  sam deploy --parameter-overrides "EnvironmentName=dev AllowedOrigin=https://winter-hacks-aws.amplify.app"
  ```
- **Old UI still visible after merging frontend changes to `main`:**
  Wait ~1 minute for Amplify's build job to show **Succeeded**, then press **`Ctrl + Shift + R`** to clear the tab's cached bundle.
- **PowerShell JSON quoting errors with AWS CLI commands:**
  In PowerShell 5.1, inline JSON flags like `--key '{"id":{"S":"..."}}'` often fail parsing. Use `--cli-input-json file://payload.json` or a small Node script using `@aws-sdk/client-dynamodb` from `backend/node_modules`.
- **Creating a new DynamoDB index or changing table keys fails in CloudFormation:**
  DynamoDB allows adding/removing **one GSI per stack update** and does not allow modifying existing table primary keys in place. Coordinate schema changes with the team first (see [`docs/team-workflow.md`](./team-workflow.md)).
