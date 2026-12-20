import type { Request, Response } from 'express';
import { z } from 'zod';
import { OperationRepository } from '../repositories/operation.repository.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { NotificationService } from '../services/notification.service.js';
import { ITEM_TYPES } from '../types/domain.js';

const operationRepo = new OperationRepository();
const notificationService = new NotificationService();
const analyticsService = new AnalyticsService();

export const analyticsQuerySchema = z
  .object({
    region: z.string().trim().min(1).max(64).optional(),
    itemType: z.enum(ITEM_TYPES).optional(),
    centerId: z.string().trim().min(1).optional(),
    shelterId: z.string().trim().min(1).optional(),
    from: z.string().trim().datetime({ offset: true }).optional(),
    to: z.string().trim().datetime({ offset: true }).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.from && val.to && Date.parse(val.from) > Date.parse(val.to)) {
      ctx.addIssue({
        code: 'custom',
        path: ['from'],
        message: 'from timestamp cannot be later than to timestamp',
      });
    }
  });

export const auditLimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const notifLimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(60).optional(),
});

export const markNotificationsReadSchema = z.object({
  notificationIds: z.array(z.string().trim().min(1).max(256)).min(1).max(50),
});

export async function listRecentAudits(req: Request, res: Response): Promise<void> {
  const { limit = 50 } = auditLimitQuerySchema.parse(req.query);
  const audits = await operationRepo.listRecentAudits(limit);
  res.status(200).json({ audits });
}

export async function listMyNotifications(req: Request, res: Response): Promise<void> {
  const { limit = 30 } = notifLimitQuerySchema.parse(req.query);
  const result = await notificationService.listNotificationsForUser(req.user!, limit);
  res.status(200).json(result);
}

export async function markMyNotificationsRead(req: Request, res: Response): Promise<void> {
  const { notificationIds } = req.body as z.infer<typeof markNotificationsReadSchema>;
  const result = await notificationService.markAsRead(req.user!.userId, notificationIds);
  res.status(200).json(result);
}

export async function getAdminAnalytics(req: Request, res: Response): Promise<void> {
  const parsed = analyticsQuerySchema.parse(req.query);
  const analytics = await analyticsService.getAdminAnalytics(parsed);
  res.status(200).json(analytics);
}
