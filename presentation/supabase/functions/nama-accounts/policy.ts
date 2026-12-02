export const passwordError = 'رمز جدید باید ۱۲ تا ۷۲ بایت باشد و دست‌کم یک حرف و یک عدد داشته باشد.';
export function validPassword(value: unknown): value is string {
  return typeof value === 'string' && [...value].length >= 12 &&
    new TextEncoder().encode(value).length <= 72 && /\p{L}/u.test(value) && /\p{N}/u.test(value);
}
export function normalizeIdentifier(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase().slice(0, 254) : '';
}
export function validEmail(value: string) {
  return value.length <= 254 && /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(value);
}
export function validUsername(value: string) {
  return /^[a-z0-9][a-z0-9_.-]{2,63}$/.test(value) && !['admin', 'demo'].includes(value);
}
export const neutralRecovery = 'اگر حساب واجد شرایط باشد، درخواست بازیابی بررسی می‌شود.';
