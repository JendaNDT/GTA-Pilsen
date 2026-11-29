import { DEBUG } from '../config.js';
import { input } from './input.js';

export function stepSimulation(game, dt) {
  const { physics } = game;
  game.transit.update(dt, game.focus, game.vehicles.cars, game.mode === 'foot', game.clock, input);
  const start = DEBUG ? performance.now() : 0;
  game.cabin?.walk(dt, input.moveX, input.moveY);
  game.transitBodies.update(game.transit.vehicles, game.focus, dt);
  game.trafficBodies.drive(game, dt);
  for (const h of game.helis) {
    if (!h.physical) continue;
    h.spinRotor(dt);
    h.physical.drive(dt, input.moveY, input.moveX, input.lift, game.heliAssist);
  }
  game.driver?.drive(dt, input.moveY, input.moveX, input.handbrake, game.steering === 'arcade', game.tireSurface);
  if (game.mode === 'foot' && !game.activities.golf.ball && !game.falls.active.has(game.player)) {
    const fx = Math.sin(game.camYaw),
      fz = Math.cos(game.camYaw);
    const dx = fx * input.moveY - fz * input.moveX,
      dz = fz * input.moveY + fx * input.moveX;
    const { player } = game;
    const wasWet = player.waterContact;
    const speed = Math.hypot(player.vx, player.vy, player.vz);
    game.fallDamage += player.update(dt, dx, dz, input.runAmount, input.handbrake);
    if (!wasWet && player.waterContact && speed > 1.25) {
      game.splashWater(player, player.water.level, Math.min(0.85, speed / 8));
    }
    // Virtuální kapsle může ustoupit před kapotou ještě před dotykem vnitřního tělesa.
    const contacts = game.player.character.character.GetActiveContacts();
    for (let i = 0; i < contacts.size(); i++) {
      const contact = contacts.at(i);
      if (!contact.mHadCollision) continue;
      const car = game.trafficBodies.carForBody(contact.mBodyB.GetIndexAndSequenceNumber());
      if (car) game.queuePedHit(game.player, car, contact.mLinearVelocity);
    }
  }
  if (game.mode === 'bike') game.bikes.step(dt, input);
  if (game.driver) game.stepWater(game.driver, dt);
  for (const vehicle of game.trafficBodies.dynamic.values()) game.stepWater(vehicle, dt);
  physics.engine.Step(dt, 1);
  game.activities.golf.ball?.step(dt);
  const budget = physics.debris.step(20);
  const roadBudget = game.colliders.roadFurniture.step(game.clock.now, budget);
  const remaining = game.trafficFurniture.step(game.clock.now, roadBudget);
  const panelBudget = game.lampBodies.step(game.clock.now, remaining);
  game.fragments.step(panelBudget, game.focus);
  game.driver?.read();
  game.trafficBodies.read(game);
  for (const h of game.helis)
    if (h.physical) {
      h.physical.read();
      const impact = h.physical.impact;
      h.physical.impact = 0;
      if (h === game.heli && impact > 5 && !h.physical.impactCooldown) {
        h.physical.impactCooldown = 0.45;
        game.audio.crash(impact, h);
        game._hurt(impact * 3);
      }
    }
  game.falls.step(dt);
  if (DEBUG) physics.lastStepMs = performance.now() - start;
}
