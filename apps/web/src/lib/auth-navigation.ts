import { adminRoles } from '@frameroom/shared';

export const studioRoles = ['photographer', 'studio_manager'] as const;

export function isPersonalWorkspacePath(pathname: string) {
  const [, section, child] = pathname.split('/');
  if (section === 'studio' || section === 'messages') return !child;
  return [
    'profile',
    'settings',
    'notifications',
    'bookings',
    'projects',
    'portfolio',
    'service-packages',
  ].includes(section);
}

export function hasStudioAccess(roles: readonly string[] = []) {
  return studioRoles.some((role) => roles.includes(role));
}

export function hasAdminAccess(roles: readonly string[] = []) {
  return adminRoles.some((role) => roles.includes(role));
}

export function safeReturnPath(value: string | null, fallback = '/home') {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    [...value].some(
      (character) =>
        character === '\\' || character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return fallback;
  const path = new URL(value, 'https://frameroom.invalid').pathname;
  try {
    const decoded = decodeURIComponent(path);
    if (
      decoded.startsWith('//') ||
      decoded.includes('\\') ||
      /^\/(auth|onboarding|reset-password)(\/|$)/i.test(decoded)
    )
      return fallback;
  } catch {
    return fallback;
  }
  return value;
}

export function accountDestination(roles: readonly string[]) {
  if (hasAdminAccess(roles)) return '/admin';
  if (roles.includes('photographer')) return '/bookings';
  if (roles.includes('studio_manager')) return '/studio';
  return '/projects';
}

export function signedInDestination(value: string | null, roles: readonly string[]) {
  const next = safeReturnPath(value, accountDestination(roles));
  if (!hasAdminAccess(roles)) return next;
  return /^\/admin(?:\/(?:accounts|booking-completions))?\/?(?:[?#]|$)/i.test(next)
    ? next
    : '/admin';
}

export function authErrorReason(code?: string) {
  if (code === 'invalid_credentials') return 'auth_invalid_credentials';
  if (code === 'email_not_confirmed') return 'email_confirmation_required';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit')
    return 'rate_limited';
  if (code === 'weak_password') return 'invalid_input';
  return 'auth_failed';
}
