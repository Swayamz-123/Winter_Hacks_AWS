import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
    SERVICE_NAME: z.string().min(1).default('winter-hacks-backend'),
    AUTH_MODE: z.enum(['dev', 'cognito']).default('dev'),
    DEV_AUTH_SECRET: z.string().min(16).default('blanket-run-local-dev-only-secret'),
    COGNITO_USER_POOL_ID: optionalNonEmptyString,
    COGNITO_CLIENT_ID: optionalNonEmptyString,
    AWS_REGION: z.string().min(1).default('ap-south-1'),
    DYNAMODB_ENDPOINT: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().url().optional(),
    ),
    AWS_ACCESS_KEY_ID: optionalNonEmptyString,
    AWS_SECRET_ACCESS_KEY: optionalNonEmptyString,
    TABLE_CENTERS: z.string().min(1).default('BlanketRun-Centers'),
    TABLE_SHELTERS: z.string().min(1).default('BlanketRun-Shelters'),
    TABLE_INVENTORY: z.string().min(1).default('BlanketRun-Inventory'),
    TABLE_SHELTER_DEMAND: z.string().min(1).default('BlanketRun-ShelterDemand'),
    TABLE_PICKUP_TASKS: z.string().min(1).default('BlanketRun-PickupTasks'),
    TABLE_OPERATIONS: z.string().min(1).default('BlanketRun-Operations'),
    SNS_TOPIC_ARN: optionalNonEmptyString,
    EVIDENCE_BUCKET_NAME: optionalNonEmptyString,
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.AUTH_MODE === 'dev') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_MODE'],
        message: 'AUTH_MODE=dev is forbidden when NODE_ENV=production',
      });
    }

    if (
      data.AUTH_MODE === 'cognito' &&
      (!data.COGNITO_USER_POOL_ID || !data.COGNITO_CLIENT_ID)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COGNITO_USER_POOL_ID'],
        message: 'COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID are required when AUTH_MODE=cognito',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

/**
 * Validates and parses environment variables using Zod.
 */
export function parseEnv(rawEnv: NodeJS.ProcessEnv): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return parsed.data;
}

export const env = parseEnv(process.env);
