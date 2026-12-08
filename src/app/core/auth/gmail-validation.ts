const GMAIL_TYPO_DOMAINS = new Set([
  'gamil.com',
  'gmial.com',
  'gmal.com',
  'gmai.com',
  'gmali.com',
  'gmaul.com',
  'gmaill.com',
  'gmil.com',
  'gimail.com',
  'gmeil.com',
  'gnail.com',
  'gmail.co',
  'gmail.cm',
  'gmail.con',
  'gmail.om',
  'gmail.co.uk',
]);

/**
 * Validates that an email address strictly uses @gmail.com and conforms to
 * Google username rules (6-30 chars, letters, numbers, single periods).
 */
export function validateStrictGmail(
  rawEmail: string,
  emptyMessage = 'Please enter a valid @gmail.com address.',
): string | null {
  const email = (rawEmail ?? '').trim().toLowerCase();
  if (!email) {
    return emptyMessage;
  }
  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex >= email.length - 1 || email.indexOf('@', atIndex + 1) >= 0) {
    return 'Please enter a valid @gmail.com address.';
  }
  const localPart = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (GMAIL_TYPO_DOMAINS.has(domain)) {
    return 'Did you mean @gmail.com? Only @gmail.com email addresses are allowed for registration.';
  }
  if (domain !== 'gmail.com') {
    return 'Only @gmail.com email addresses are allowed for registration.';
  }
  const plusIndex = localPart.indexOf('+');
  const baseLocal = plusIndex >= 0 ? localPart.slice(0, plusIndex) : localPart;
  if (
    baseLocal.length < 6 ||
    baseLocal.length > 30 ||
    baseLocal.startsWith('.') ||
    baseLocal.endsWith('.') ||
    baseLocal.includes('..') ||
    !/^[a-z0-9.]+$/.test(baseLocal)
  ) {
    return 'Gmail usernames must be 6–30 characters using letters, numbers, or single periods.';
  }
  return null;
}
