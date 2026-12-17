# Team Collaboration & Git Workflow

## 1. Team Ownership (3–4 Members)

| Role | Scope | Primary Folders |
| :--- | :--- | :--- |
| **Member 1** | Inventory backend, DynamoDB schema & transactional consistency | `backend/src/repositories/`, `backend/src/services/inventory*`, `backend/src/db/` |
| **Member 2** | Shelter demand, Haversine allocation engine & pickup lifecycle | `backend/src/services/demand*`, `backend/src/services/allocation*`, `backend/src/services/pickup*` |
| **Member 3** | Frontend app, role dashboards, TanStack Query & UI components | `frontend/src/` |
| **Member 4** | AWS SAM/CloudFormation, Cognito auth, Lambda adapter & concurrency tests | `infra/`, `backend/src/middleware/auth*`, `backend/tests/concurrency*` |

*(For a 3-person team, Member 4's AWS/auth/concurrency responsibilities are shared across Members 1 and 2.)*

## 2. Git Branching Model

```text
main (protected — demo-ready releases only)
  └── develop (integration branch)
       ├── feature/inventory
       ├── feature/demand-allocation
       ├── feature/pickups
       ├── feature/frontend
       └── feature/aws-infrastructure
```

*(Active setup branch in progress: `swayam`, merged cleanly via PR/fast-forward into `main` after verified phases.)*

## 3. Team Rules
1. Never commit directly to `main`.
2. Pull/rebase from `develop` (or `main`) before opening a PR so conflicts are resolved locally.
3. Update `docs/api-contract.md` and `docs/database-schema.md` whenever endpoints or table attributes change.
4. Keep `.env` files untracked; document every new variable in `.env.example` and `README.md`.
5. Run `npm run typecheck`, `npm test`, and `npm run lint` before pushing.
