import { z } from 'zod';

/**
 * Shared validation constants synchronized verbatim with
 * firebase-blueprint.json and firestore.rules.
 */
export const VALIDATION_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  OWNER_NAME_MIN: 1,
  OWNER_NAME_MAX: 80,
  SALON_NAME_MIN: 1,
  SALON_NAME_MAX: 100,
  ADDRESS_MIN: 1,
  ADDRESS_MAX: 280,
  EMAIL_MAX: 160,
  PHONE_MAX: 24,
  PHONE_COUNTRY_MAX: 8,
  PHONE_PATTERN: /^[0-9+\-\s]*$/,
  COUNTRY_CODE_PATTERN: /^\+[0-9]{1,5}$/,
  HOUR_PATTERN: /^(0[1-9]|1[0-2])$/,
  MINUTE_PATTERN: /^[0-5][0-9]$/,
  TIME_STR_MAX: 10,
  DATE_STR_MAX: 20,
  AVATAR_MAX: 250000,
  PHOTO_MAX: 300000,
  PHOTO_LABEL_MAX: 60,
  MAX_SALON_PHOTOS: 5,
  MAX_SALON_SERVICES: 30,
  MAX_POST_SKILLS: 15,
  MIN_RADIUS_KM: 1,
  MAX_RADIUS_KM: 10,
  MIN_WORKERS: 1,
  MAX_WORKERS: 10,
  MIN_EXP_YEARS: 0,
  MAX_EXP_YEARS: 40,
  MIN_AGE: 18,
  MAX_AGE: 70,
  NOTES_MAX: 300,
  SUMMARY_MAX: 280,
  AI_SUMMARY_MAX: 600,
  AVAILABILITY_NOTE_MAX: 200,
  NOTIF_TITLE_MAX: 80,
  NOTIF_MESSAGE_MAX: 240,
} as const;

export const PREDEFINED_QUICK_HIRE_SKILLS = [
  'Hair Cutting',
  'Beard Styling',
  'Hair Color',
  'Shaving',
  'Head Massage',
  'Hair Treatment',
  'Keratin Treatment',
  'Kids Haircut',
  'Hair Styling',
  'Beard Trim',
] as const;

export const PREDEFINED_SALON_SERVICES = [
  'Haircut',
  'Shave / Beard Trim',
  'Hair Coloring',
  'Facial',
  'Head Massage',
  'Styling',
  'Threading',
  'Waxing',
] as const;

export const DEFAULT_QUICK_HIRE_SKILLS = [
  'Hair Cutting',
  'Beard Styling',
  'Hair Color',
] as const;

export const QuickHireDraftSchema = z.object({
  skills: z
    .array(z.string().trim().min(1).max(40))
    .min(1, 'Select at least one skill')
    .max(VALIDATION_LIMITS.MAX_POST_SKILLS),
  radiusKm: z
    .number()
    .int()
    .min(VALIDATION_LIMITS.MIN_RADIUS_KM)
    .max(VALIDATION_LIMITS.MAX_RADIUS_KM),
  workerCount: z
    .number()
    .int()
    .min(VALIDATION_LIMITS.MIN_WORKERS)
    .max(VALIDATION_LIMITS.MAX_WORKERS)
    .default(1),
  minExperienceYears: z
    .number()
    .int()
    .min(VALIDATION_LIMITS.MIN_EXP_YEARS)
    .max(VALIDATION_LIMITS.MAX_EXP_YEARS),
  maxExperienceYears: z
    .number()
    .int()
    .min(VALIDATION_LIMITS.MIN_EXP_YEARS)
    .max(VALIDATION_LIMITS.MAX_EXP_YEARS)
    .optional(),
  shiftStart: z.string().trim().min(4).max(VALIDATION_LIMITS.TIME_STR_MAX),
  shiftEnd: z.string().trim().min(4).max(VALIDATION_LIMITS.TIME_STR_MAX),
  minAge: z.number().int().min(VALIDATION_LIMITS.MIN_AGE).max(VALIDATION_LIMITS.MAX_AGE).optional(),
  maxAge: z.number().int().min(VALIDATION_LIMITS.MIN_AGE).max(VALIDATION_LIMITS.MAX_AGE).optional(),
  startDate: z.string().trim().max(VALIDATION_LIMITS.DATE_STR_MAX),
  endDate: z.string().trim().max(VALIDATION_LIMITS.DATE_STR_MAX),
  aiSummary: z.string().trim().max(VALIDATION_LIMITS.AI_SUMMARY_MAX).optional(),
});

export const AiQuickHireBriefResponseSchema = z.object({
  recommendedSkills: z.array(z.string().trim().min(1).max(40)).min(1).max(8),
  suggestedRadiusKm: z.number().int().min(1).max(10),
  suggestedMinExperienceYears: z.number().int().min(0).max(20),
  suggestedShiftStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  suggestedShiftEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  summary: z.string().trim().min(10).max(VALIDATION_LIMITS.AI_SUMMARY_MAX),
  screeningTips: z.array(z.string().trim().min(4).max(120)).min(1).max(4),
});

export type AiQuickHireBriefResponse = z.infer<typeof AiQuickHireBriefResponseSchema>;

export const AvailabilityPostDraftSchema = z.object({
  workerId: z.string().trim().min(1).max(VALIDATION_LIMITS.ID_MAX).regex(VALIDATION_LIMITS.ID_PATTERN),
  fullName: z.string().trim().min(1).max(VALIDATION_LIMITS.OWNER_NAME_MAX),
  photoUrl: z.string().max(VALIDATION_LIMITS.PHOTO_MAX).default(''),
  skills: z.array(z.string().trim().min(1).max(40)).min(1).max(VALIDATION_LIMITS.MAX_POST_SKILLS),
  preferredAreas: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  experienceYears: z.number().int().min(0).max(40).default(0),
  distanceKm: z.number().min(0).max(100).default(0),
  phone: z.string().trim().max(VALIDATION_LIMITS.PHONE_MAX).regex(VALIDATION_LIMITS.PHONE_PATTERN).default(''),
  shiftStart: z.string().trim().max(VALIDATION_LIMITS.TIME_STR_MAX).default('09:00'),
  shiftEnd: z.string().trim().max(VALIDATION_LIMITS.TIME_STR_MAX).default('21:00'),
  availableDate: z.string().trim().max(VALIDATION_LIMITS.DATE_STR_MAX),
  endDate: z.string().trim().max(VALIDATION_LIMITS.DATE_STR_MAX),
  note: z.string().trim().max(VALIDATION_LIMITS.SUMMARY_MAX).default(''),
});

export const AvailabilityResponseSchema = z.object({
  postId: z.string().trim().min(1).max(VALIDATION_LIMITS.ID_MAX).regex(VALIDATION_LIMITS.ID_PATTERN),
  workerId: z.string().trim().min(1).max(VALIDATION_LIMITS.ID_MAX).regex(VALIDATION_LIMITS.ID_PATTERN),
  ownerId: z.string().trim().min(1).max(VALIDATION_LIMITS.ID_MAX).regex(VALIDATION_LIMITS.ID_PATTERN),
  salonName: z.string().trim().min(1).max(VALIDATION_LIMITS.SALON_NAME_MAX),
  message: z.string().trim().min(1, 'Enter a brief message for the worker.').max(VALIDATION_LIMITS.SUMMARY_MAX),
  responseType: z.enum(['call_request', 'shift_offer', 'message']).default('message'),
});

export type AvailabilityPostDraft = z.infer<typeof AvailabilityPostDraftSchema>;

export function sanitizeText(value: string, maxLength: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function isValidEntityId(id: string): boolean {
  return id.length > 0 && id.length <= VALIDATION_LIMITS.ID_MAX && VALIDATION_LIMITS.ID_PATTERN.test(id);
}
