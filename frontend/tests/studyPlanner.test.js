import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatePlan, formatMinutes, moveItem, recomputeBundle, studyDates, toCreatePayload, validatePlanForm } from '../src/features/studyPlanner/planUtils.js';

const form = (over = {}) => ({
  courseName: 'Calculus', examDate: '2026-12-14', startDate: '', courseDifficulty: '', dailyMinutes: 90, studyDays: [1, 3],
  topics: [{ name: 'Limits' }, { name: 'Derivatives' }], preferredTime: '', breakMinutes: '', knowledgeLevel: 'beginner', goal: 'pass',
  customGoal: '', instructions: '', completedTopics: [], difficultTopics: [], ...over,
});

test('study dates stop before the exam day and follow selected weekdays', () => {
  // 2026-12-07 is a Monday.
  assert.deepEqual(studyDates('2026-12-07', '2026-12-14', [1, 3]), ['2026-12-07', '2026-12-09']);
  assert.deepEqual(studyDates('2026-12-14', '2026-12-07', [1]), []);
  const estimate = estimatePlan({ startDate: '2026-12-07', examDate: '2026-12-14', studyDays: [1, 3], dailyMinutes: 90, topics: [{ name: 'A' }, { name: ' ' }] });
  assert.equal(estimate.studyDayCount, 2);
  assert.equal(estimate.totalMinutes, 180);
  assert.equal(estimate.minutesPerTopic, 180);
});

test('plan form validation blocks impossible schedules with helpful messages', () => {
  assert.deepEqual(validatePlanForm(form(), '2026-12-07'), {});
  assert.match(validatePlanForm(form({ examDate: '2026-12-01' }), '2026-12-07').examDate, /after today/);
  assert.match(validatePlanForm(form({ examDate: '2027-12-01' }), '2026-12-07').examDate, /at most 120 days/);
  assert.match(validatePlanForm(form({ topics: [{ name: 'Limits' }, { name: 'limits ' }] }), '2026-12-07').topics, /only be listed once/);
  assert.match(validatePlanForm(form({ studyDays: [0] , examDate: '2026-12-09' }), '2026-12-07').studyDays, /fall before your exam/);
  assert.match(validatePlanForm(form({ goal: 'custom' }), '2026-12-07').customGoal, /Describe/);
  assert.match(validatePlanForm(form({ dailyMinutes: 5 }), '2026-12-07').dailyMinutes, /15 and 720/);
});

test('create payload trims input and only keeps flags for listed topics', () => {
  const payload = toCreatePayload(form({ courseName: '  Calculus ', topics: [{ name: ' Limits ' }, { name: '' }], difficultTopics: ['Limits', 'Ghost'], breakMinutes: '10', preferredTime: 'evening' }));
  assert.deepEqual(payload.topics, [{ name: 'Limits', description: '' }]);
  assert.deepEqual(payload.difficultTopics, ['Limits']);
  assert.equal(payload.courseName, 'Calculus');
  assert.equal(payload.breakMinutes, 10);
  assert.equal(payload.preferredTime, 'evening');
  assert.equal('startDate' in payload, false);
});

test('local progress recomputation matches the server rules', () => {
  const bundle = {
    topics: [{ id: 't1', manuallyCompleted: false }],
    days: [{ date: '2026-12-07' }],
    progress: {},
    sessions: [
      { id: 's1', topicId: 't1', date: '2026-12-07', durationMinutes: 90, status: 'completed', actualMinutes: 80 },
      { id: 's2', topicId: 't1', date: '2026-12-07', durationMinutes: 30, status: 'pending', actualMinutes: null },
    ],
  };
  const result = recomputeBundle(bundle);
  assert.equal(result.progress.percent, 75);
  assert.equal(result.progress.actualMinutes, 80);
  assert.equal(result.topics[0].status, 'in_progress');
  assert.equal(result.days[0].completedCount, 1);
  assert.equal(recomputeBundle({ ...bundle, topics: [{ id: 't1', manuallyCompleted: true }] }).topics[0].progress, 100);
});

test('formatting and reordering helpers', () => {
  assert.equal(formatMinutes(45), '45 min');
  assert.equal(formatMinutes(120), '2 h');
  assert.equal(formatMinutes(135), '2 h 15 min');
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moveItem(['a', 'b'], 0, -1), ['a', 'b']);
});
