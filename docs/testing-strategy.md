# Blanket Run — Testing Strategy

## 1. Test Pyramid (Vitest + Supertest)

| Layer | File(s) | Target | What It Proves |
| :--- | :--- | :--- | :--- |
| **Config & Schema** | `backend/tests/schema.test.ts` | Pure unit | Zod production safety (`AUTH_MODE=dev` blocked in prod), 6 DynamoDB table keys/GSIs, local vs. cloud client config |
| **Repositories** | `backend/tests/repositories.test.ts` | Mocked DocumentClient | `QueryCommand` + GSI usage (no `Scan`), `ConditionalCheckFailedException` -> `409 Conflict` |
| **Allocation & Invariants** | `backend/tests/allocation.engine.test.ts` | Pure unit | Haversine distance, priority + nearest-center matching without double-counting, inventory accounting invariant |
| **Auth & RBAC** | `backend/tests/auth.test.ts` | Supertest | Dev JWT issuance/verification, `401` on invalid/missing tokens, `403` on non-admin routes |
| **AWS Lambda & Cognito** | `backend/tests/aws.phase4.test.ts` | Handler + unit | Cognito group precedence, `@codegenie/serverless-express` v5 HTTP API v2 invocation, DynamoDB Streams parsing |
| **End-to-End & 50-Claim Concurrency** | `backend/tests/phase2.e2e.test.ts` | Live DynamoDB Local / AWS | Ownership checks, idempotency replay/conflict, **50 simultaneous volunteer claims** (`1` succeeds, `49` receive `409`), full lifecycle, over-allocation & reassignment |

## 2. Running Tests Locally (Docker + DynamoDB Local)

```powershell
docker compose exec backend npm test
```

## 3. Running the Concurrency Test Against Real AWS DynamoDB (Phase 5)
Before final submission, point a test run at the deployed AWS dev tables (with an authenticated IAM developer profile, `DYNAMODB_ENDPOINT` unset):
1. Set `AUTH_MODE=dev` in an isolated test environment OR issue valid Cognito volunteer tokens for the test harness.
2. Run `vitest run tests/phase2.e2e.test.ts` against the real `ap-south-1` DynamoDB tables and verify `1` `200` and `49` `409` responses.
