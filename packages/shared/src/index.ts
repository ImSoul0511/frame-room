import { z } from 'zod';

export * from './business.js';
export * from './locale.js';
export * from './locations.js';

export const adminRoles = ['system_admin', 'admin_viewer'] as const;
export const roleSchema = z.enum(['client', 'photographer', 'studio_manager', ...adminRoles]);
export type Role = z.infer<typeof roleSchema>;
export const registrationRoleSchema = z.enum(['client', 'photographer']);
export type RegistrationRole = z.infer<typeof registrationRoleSchema>;
export const healthResponseSchema = z.object({ ok: z.literal(true), service: z.string() });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
