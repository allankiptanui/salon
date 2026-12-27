import { isMissingAuthUser, matchesSecret, safeErrorCode } from './retry-policy.ts';

Deno.test('safeErrorCode retains constrained provider codes', () => {
  if (safeErrorCode({ code: 'user_not_found' }) !== 'user_not_found') {
    throw new Error('expected stable provider error code');
  }
});

Deno.test('safeErrorCode rejects messages and unsafe values', () => {
  if (safeErrorCode({ code: 'email:someone@example.com' }) !== 'unclassified') {
    throw new Error('unsafe code was not sanitized');
  }
  if (safeErrorCode(new Error('private detail')) !== 'unclassified') {
    throw new Error('error message leaked into code');
  }
});

Deno.test('missing Auth identity is recognized by not-found status', () => {
  if (!isMissingAuthUser({ status: 404, code: 'user_not_found' })) {
    throw new Error('expected missing Auth user');
  }
});

Deno.test('other Auth failures remain retryable', () => {
  if (isMissingAuthUser({ status: 503, code: 'service_unavailable' })) {
    throw new Error('transient provider error was misclassified');
  }
});


Deno.test('worker secret comparison accepts the configured secret', async () => {
  if (!(await matchesSecret('a'.repeat(48), 'a'.repeat(48)))) {
    throw new Error('expected matching worker secret');
  }
});

Deno.test('worker secret comparison rejects mismatches and weak configuration', async () => {
  if (await matchesSecret('a'.repeat(48), 'b'.repeat(48))) {
    throw new Error('mismatched worker secret was accepted');
  }
  if (await matchesSecret('a'.repeat(48), 'short')) {
    throw new Error('weak configured secret was accepted');
  }
  if (await matchesSecret('', 'a'.repeat(48))) {
    throw new Error('empty supplied secret was accepted');
  }
});
