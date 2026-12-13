import { z } from 'zod';

export * from './business.js';
export * from './locale.js';
export * from './locations.js';

export const defaultUploadInputLimitMiB = 25;
export const defaultUploadInputLimit = defaultUploadInputLimitMiB * 1024 * 1024;
const largeImageInputBuckets = new Set([
  'portfolio-images',
  'brief-references',
  'room-files',
  'conversation-files',
]);

export function uploadInputLimit(bucket: string) {
  return largeImageInputBuckets.has(bucket) ? 50 * 1024 * 1024 : defaultUploadInputLimit;
}

export const adminRoles = ['system_admin', 'admin_viewer'] as const;
export const adminRoleSchema = z.enum(adminRoles);
export const adminRoleChangeSchema = z
  .object({
    expectedRole: adminRoleSchema.nullable(),
    role: adminRoleSchema.nullable(),
  })
  .strict()
  .refine(({ expectedRole, role }) => expectedRole !== role);
export type AdminRoleChange = z.infer<typeof adminRoleChangeSchema>;
export type AdminAccount = {
  id: string;
  displayName: string;
  userName: string;
  role: z.infer<typeof adminRoleSchema> | null;
};
export const roleSchema = z.enum(['client', 'photographer', 'studio_manager', ...adminRoles]);
export type Role = z.infer<typeof roleSchema>;
export const registrationRoleSchema = z.enum(['client', 'photographer']);
export type RegistrationRole = z.infer<typeof registrationRoleSchema>;
export const healthResponseSchema = z.object({ ok: z.literal(true), service: z.string() });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
