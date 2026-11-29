import test from 'node:test';
import assert from 'node:assert/strict';
import { currentActivity, allowed, blockingMessage } from '../src/game/player-state.js';

const availableIn = {
  openMap: ['foot', 'car', 'bike', 'heli', 'transit', 'cabin', 'shift', 'map', 'graphics', 'golf', 'trial'],
  openPhoto: ['foot', 'car', 'bike', 'heli', 'transit', 'cabin', 'shift', 'menu', 'photo', 'golf', 'trial'],
  openMenu: [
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
    'bowling',
    'pool',
    'targets',
    'trial',
  ],
  mouseLock: ['foot', 'cabin', 'graphics', 'trial'],
  timeJump: ['foot', 'car', 'bike', 'heli', 'transit', 'cabin', 'graphics', 'golf', 'trial'],
  takeJob: ['foot', 'car', 'bike', 'heli', 'transit', 'cabin', 'menu', 'map', 'graphics', 'photo'],
  enterVehicle: ['foot', 'menu', 'map', 'graphics', 'photo'],
  adaptGraphics: ['foot', 'car', 'bike', 'heli', 'transit', 'cabin', 'shift', 'menu', 'photo', 'golf', 'trial'],
  render3d: [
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
};
// Očekávání vycházejí z obsluh kláves, menu, fotorežimu, vykreslení a nabídky práce před E92.
const cases = [
  ['foot', {}],
  ['car', { mode: 'car' }],
  ['bike', { mode: 'bike' }],
  ['heli', { mode: 'heli' }],
  ['transit', { mode: 'transit' }],
  ['cabin', { mode: 'transit', cabin: {} }],
  ['shift', { mode: 'transit', shifts: { active: {} } }],
  ['menu', { paused: true }],
  ['map', { mapOpen: true }],
  ['graphics', { graphicsBusy: true }],
  ['photo', { paused: true, photo: { active: true } }],
  ['golf', { activities: { active: {}, playingGolf: true, golf: { ball: {} } } }],
  ['bowling', { activities: { active: {}, playingBowling: true } }],
  [
    'pool',
    {
      activities: {
        active: {},
        playingBowling: true,
        bowling: { pool: { table: {} } },
      },
    },
  ],
  ['targets', { activities: { active: {}, playingTargets: true } }],
  ['trial', { activities: { active: {} } }],
];
for (const [activity, fields] of cases) {
  test('stav hráče a nabídka akcí · ' + activity, () => {
    const view = {
      mode: 'foot',
      input: { enabled: true },
      freeLook: true,
      ...fields,
    };
    assert.equal(currentActivity(view), activity);
    for (const [action, activities] of Object.entries(availableIn)) {
      assert.equal(allowed(view, action), activities.includes(activity), action);
    }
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
  const bowling = {
    mode: 'foot',
    activities: { active: {}, playingBowling: true },
    jobs: { job: {} },
  };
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
    const view = {
      mode: 'foot',
      input: { enabled: true },
      freeLook: true,
      ...fields,
    };
    for (const [question, yes] of Object.entries(otherQuestions))
      assert.equal(allowed(view, question), yes.includes(activity), activity + ' · ' + question);
  }
});
