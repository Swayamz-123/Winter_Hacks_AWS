import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import { AppError } from '../middleware/notFound.middleware.js';

/**
 * Maps DynamoDB conditional/transaction failures into clean domain AppErrors.
 */
export function mapDynamoError(error: unknown, conflictMessage: string): never {
  if (error instanceof ConditionalCheckFailedException) {
    throw new AppError(conflictMessage, 409, 'CONFLICT');
  }

  if (error instanceof TransactionCanceledException) {
    const reasons = error.CancellationReasons ?? [];
    const hasConditionalFailure = reasons.some(
      (reason) => reason.Code === 'ConditionalCheckFailed',
    );
    if (hasConditionalFailure) {
      throw new AppError(conflictMessage, 409, 'TRANSACTION_CONFLICT');
    }
    throw new AppError(conflictMessage, 409, 'TRANSACTION_CANCELED');
  }

  throw error;
}
