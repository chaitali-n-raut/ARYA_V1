import test from 'node:test';
import assert from 'node:assert/strict';
import { hasValidRegistrationResume, transitionToRegistrationEdit, transitionToRegistrationReview } from '../../src/services/driveRegistration';

const questions: any[] = [
  { id: 'email', label: 'Email', type: 'email', required: true },
  { id: 'role', label: 'Preferred role', type: 'short_answer', required: true }
];

test('Review Answers transitions to a validated review state and Edit Answers preserves values', () => {
  const values = { email: 'aarav@example.com', role: 'Software Engineer' };
  const review = transitionToRegistrationReview(questions, values);
  assert.equal(review.view, 'review');
  assert.deepEqual(review.errors, {});
  const edit = transitionToRegistrationEdit(review.answers);
  assert.equal(edit.view, 'form');
  assert.deepEqual(edit.answers, values);
});

test('invalid required answers stay on the form and report question errors', () => {
  const review = transitionToRegistrationReview(questions, { email: 'bad-email', role: '' });
  assert.equal(review.view, 'form');
  assert.deepEqual(Object.keys(review.errors).sort(), ['email', 'role']);
});

test('a required resume must be selected from this student’s available resume IDs', () => {
  assert.equal(hasValidRegistrationResume(true, 'owned-1', ['owned-1', 'owned-2']), true);
  assert.equal(hasValidRegistrationResume(true, 'other-student-resume', ['owned-1']), false);
  assert.equal(hasValidRegistrationResume(true, undefined, ['owned-1']), false);
  assert.equal(hasValidRegistrationResume(false, undefined, []), true);
});
