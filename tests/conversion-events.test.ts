import assert from 'node:assert/strict';
import {
  CONVERSION_EVENT_NAMES,
  createConversionEventLogParams,
  getJarProgressReachedEventKey,
  getJarProgressReachedStorageKey,
} from '../src/conversion-events.ts';

assert.deepEqual(CONVERSION_EVENT_NAMES, [
  'jar_progress_reached_1000',
  'reward_claim_started',
  'reward_claim_completed',
  'ad_watch_for_reward_started',
  'ad_watch_for_reward_completed',
  'reward_claim_blocked',
  'friend_invite_shared',
  'review_requested',
  'other_app_opened',
  'home_shortcut_prompt_shown',
  'notification_agreed',
]);

assert.deepEqual(createConversionEventLogParams('reward_claim_started', {
  coins: 1000,
  jarGoal: 1000,
}), {
  log_name: 'reward_claim_started',
  log_type: 'event',
  params: {
    event_name: 'reward_claim_started',
    coins: 1000,
    jarGoal: 1000,
  },
});

assert.equal(getJarProgressReachedEventKey({ coins: 999, jarGoal: 1000, completedJars: 0 }), null);
assert.equal(getJarProgressReachedEventKey({ coins: 1000, jarGoal: 1000, completedJars: 0 }), '0:1000');
assert.equal(getJarProgressReachedEventKey({ coins: 1200, jarGoal: 1000, completedJars: 3 }), '3:1000');
assert.equal(
  getJarProgressReachedStorageKey('user-1'),
  'money-jar:conversion:jar_progress_reached_1000:user-1',
);

assert.deepEqual(createConversionEventLogParams('reward_claim_blocked', {
  errorCode: '4105',
  suspended: true,
}), {
  log_name: 'reward_claim_blocked',
  log_type: 'event',
  params: {
    event_name: 'reward_claim_blocked',
    errorCode: '4105',
    suspended: true,
  },
});

console.log('conversion event tests passed');
