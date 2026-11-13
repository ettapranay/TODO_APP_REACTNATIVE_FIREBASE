const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'That email address is not valid.',
  'auth/user-not-found': 'No account found with that email.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/weak-password': 'Choose a stronger password (at least 6 characters).',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'No internet connection. Check your network and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'firestore/permission-denied': 'You do not have permission to do that.',
  'firestore/unavailable': 'Service temporarily unavailable. Try again shortly.',
};

export function friendlyError(e: unknown): string {
  const code = (e as {code?: string})?.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  return (e as {message?: string})?.message ?? 'Something went wrong. Please try again.';
}
