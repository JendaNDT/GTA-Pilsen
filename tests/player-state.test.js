import test from 'node:test';
import assert from 'node:assert/strict';
import { currentActivity, allowed, blockingMessage } from '../src/game/player-state.js';

const actions = [
  'openMap',
  'openPhoto',
  'openMenu',
  'mouseLock',
  'timeJump',
  'takeJob',
  'enterVehicle',
  'adaptGraphics',
  'render3d',
];
// Očekávání vycházejí z obsluh kláves, menu, fotorežimu, vykreslení a nabídky práce před E92.
const cases = [
  ['foot', {}, '111111111'],
  ['car', { mode: 'car' }, '111011011'],
  ['bike', { mode: 'bike' }, '111011011'],
  ['heli', { mode: 'heli' }, '111011011'],
  ['transit', { mode: 'transit' }, '111011011'],
  ['cabin', { mode: 'transit', cabin: {} }, '111111011'],
  ['shift', { mode: 'transit', shifts: { active: {} } }, '111000011'],
  ['menu', { paused: true }, '011001111'],
  ['map', { mapOpen: true }, '101001101'],
  ['graphics', { graphicsBusy: true }, '101111101'],
  ['photo', { paused: true, photo: { active: true } }, '011001111'],
  ['golf', { activities: { active: {}, playingGolf: true, golf: { ball: {} } } }, '111010011'],
  ['bowling', { activities: { active: {}, playingBowling: true } }, '001000000'],
  ['pool', { activities: { active: {}, playingBowling: true, bowling: { pool: { table: {} } } } }, '001000000'],
  ['targets', { activities: { active: {}, playingTargets: true } }, '001000000'],
  ['trial', { activities: { active: {} } }, '111110011'],
];
for (const [activity, fields, answers] of cases) {
  test('stav hráče a nabídka akcí · ' + activity, () => {
    const view = { mode: 'foot', input: { enabled: true }, freeLook: true, ...fields };
    assert.equal(currentActivity(view), activity);
    for (const [i, action] of actions.entries()) assert.equal(allowed(view, action), answers[i] === '1', action);
  });
}
test('souběžné činnosti zachovají omezení směny i probíhající zakázky', () => {
  const shift = { mode: 'transit', mapOpen: true, shifts: { active: {} } };
  assert.equal(currentActivity(shift), 'map');
  assert.equal(allowed(shift, 'timeJump'), false);
  assert.equal(allowed(shift, 'openPhoto'), false);
  const cabin = { cabin: {}, mode: 'transit', jobs: { job: {} } };
  assert.equal(currentActivity(cabin), 'cabin');
  assert.equal(allowed(cabin, 'takeJob'), false);
  const bowling = { mode: 'foot', activities: { active: {}, playingBowling: true }, jobs: { job: {} } };
  assert.equal(currentActivity(bowling), 'bowling');
  assert.equal(allowed(bowling, 'openMap'), false);
  assert.equal(allowed(bowling, 'takeJob'), false);
  assert.equal(blockingMessage(bowling.activities), 'Nejdřív odejdi z bowlingu.');
});

const otherQuestions = {
  renderBowling: ['bowling', 'pool'],
  runFrame: [
    'foot',
    'car',
    'bike',
    'heli',
    'transit',
    'cabin',
    'shift',
    'map',
    'graphics',
    'golf',
    'bowling',
    'pool',
    'targets',
    'trial',
  ],
  updateCity: [
    'foot',
    'car',
    'bike',
    'heli',
    'transit',
    'cabin',
    'shift',
    'menu',
    'map',
    'graphics',
    'photo',
    'golf',
    'trial',
  ],
  chooseActivity: ['foot', 'menu', 'map', 'graphics', 'photo', 'golf', 'trial'],
  startActivity: [
    'foot',
    'car',
    'bike',
    'heli',
    'transit',
    'cabin',
    'menu',
    'map',
    'graphics',
    'photo',
    'golf',
    'bowling',
    'pool',
    'targets',
    'trial',
  ],
  footAction: [
    'foot',
    'car',
    'bike',
    'heli',
    'transit',
    'cabin',
    'menu',
    'map',
    'graphics',
    'photo',
    'bowling',
    'pool',
    'targets',
    'trial',
  ],
  enterCabin: ['foot', 'car', 'heli', 'transit', 'cabin', 'menu', 'map', 'graphics', 'photo'],
  garageOnFoot: ['foot', 'menu', 'map', 'graphics', 'photo', 'golf', 'bowling', 'pool', 'targets', 'trial'],
  walk: ['foot', 'menu', 'map', 'graphics', 'photo', 'bowling', 'pool', 'targets', 'trial'],
};

test('dílčí otázky simulace a nabídky mají výsledek pro každou činnost', () => {
  for (const [activity, fields] of cases) {
    const view = { mode: 'foot', input: { enabled: true }, freeLook: true, ...fields };
    for (const [question, yes] of Object.entries(otherQuestions))
      assert.equal(allowed(view, question), yes.includes(activity), activity + ' · ' + question);
  }
});
