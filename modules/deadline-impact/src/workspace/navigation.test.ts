import { expect, test } from 'vitest';
import { currentAddress, parsePlace } from './navigation';

test('people land in the workspace of their role', () => {
  for (const hash of ['', '#/', '#/login', '#/login?error=x', '#/invite/abc']) {
    expect(currentAddress(hash, true)).toBe('#/dashboard');
    expect(currentAddress(hash, false)).toBe('#/me');
  }
});
test('links made before the employee pages moved still open the right page', () => {
  expect(currentAddress('#/tasks?task=M-31%3A2', true)).toBe('#/me/tasks?task=M-31%3A2');
  expect(currentAddress('#/meetings?googleError=x', false)).toBe('#/me/meetings?googleError=x');
  expect(currentAddress('#/settings', false)).toBe('#/me/settings');
  expect(currentAddress('#/settings', true)).toBeNull();
  expect(currentAddress('#/me/tasks', false)).toBeNull();
});
test('an employee who types a lead address is not moved, so the page can refuse it', () => {
  expect(currentAddress('#/deadline', false)).toBeNull();
  expect(parsePlace('#/deadline/risk-register')).toMatchObject({ area: 'lead', page: 'deadline', section: 'risk-register' });
  expect(parsePlace('#/me/tasks?task=1')).toMatchObject({ area: 'me', myPage: 'tasks' });
  expect(parsePlace('#/me/admin').area).toBe('unknown');
  expect(parsePlace('#/anything').area).toBe('unknown');
});
