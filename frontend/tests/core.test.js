import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDueDate, fromDateKey, toDateKey } from '../src/lib/dates.js';
import { parseTags, safeRedirect, validatePassword, validateRequiredText } from '../src/lib/validation.js';

test('date keys round-trip and reject impossible calendar dates', () => {
  assert.equal(toDateKey(fromDateKey('2026-11-27')), '2026-11-27');
  assert.equal(fromDateKey('2026-02-30'), null);
  assert.equal(fromDateKey('27-11-2026'), null);
});

test('due dates distinguish date-only tasks from timed tasks', () => {
  const allDay = buildDueDate('2026-11-27', '');
  assert.equal(allDay.allDay, true);
  assert.equal(new Date(allDay.dueDate).getHours(), 23);

  const timed = buildDueDate('2026-11-27', '09:30');
  assert.equal(timed.allDay, false);
  assert.equal(new Date(timed.dueDate).getHours(), 9);
  assert.equal(buildDueDate('', '').dueDate, null);
});

test('tag validation normalizes, deduplicates and rejects malformed tags', () => {
  assert.deepEqual(parseTags(' Focus, focus, write-notes '), { tags: ['focus', 'write-notes'], error: '' });
  assert.match(parseTags('two, tags!').error, /not a valid tag/);
});

test('password validation enforces character and UTF-8 byte limits', () => {
  assert.equal(validatePassword('secure-1234'), '');
  assert.match(validatePassword('letters-only'), /letter and one number/);
  assert.match(validatePassword('a'.repeat(70) + '1😀'), /72 characters/);
});

test('text validation trims whitespace and redirects stay same-origin', () => {
  assert.equal(validateRequiredText('   ', 'Title', 200), 'Title is required.');
  assert.equal(validateRequiredText(' A task ', 'Title', 200), '');
  assert.equal(safeRedirect('/tasks', '/dashboard'), '/tasks');
  assert.equal(safeRedirect('//attacker.example', '/dashboard'), '/dashboard');
  assert.equal(safeRedirect('https://attacker.example', '/dashboard'), '/dashboard');
});
