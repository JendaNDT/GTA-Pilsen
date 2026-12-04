import assert from 'node:assert/strict';
import test from 'node:test';
import {
  drawActivityIcon,
  drawBikeIcon,
  drawDot,
  drawGarageIcon,
  drawHeliIcon,
  drawLandmarkIcon,
  drawOwnedCarIcon,
  drawPedestrianSign,
  drawPlayerArrow,
  drawPoliceIcon,
  drawSelectionRing,
  drawTransitStopIcon,
} from '../src/game/map-icons.js';

function mockContext() {
  const ops = [];
  let depth = 0;
  return {
    ops,
    get depth() {
      return depth;
    },
    save() {
      depth++;
      ops.push('save');
    },
    restore() {
      depth--;
      ops.push('restore');
    },
    translate() {},
    rotate() {},
    beginPath() {
      ops.push('path');
    },
    closePath() {},
    arc() {},
    roundRect() {},
    moveTo() {},
    lineTo() {},
    fillRect() {},
    fill() {
      ops.push('fill');
    },
    stroke() {
      ops.push('stroke');
    },
  };
}

test('všechny vektorové piktogramy 2D mapy kreslí vyváženě bez rozhození stavu plátna', () => {
  const g = mockContext();
  drawDot(g, 10, 10, 4, '#fff');
  drawLandmarkIcon(g, 20, 20, true, true);
  drawLandmarkIcon(g, 30, 20, false, false);
  drawActivityIcon(g, 40, 20, { golf: true });
  drawActivityIcon(g, 50, 20, { bowling: true });
  drawActivityIcon(g, 60, 20, { targets: true });
  drawActivityIcon(g, 70, 20, {});
  drawGarageIcon(g, 80, 20);
  drawOwnedCarIcon(g, 90, 20);
  drawHeliIcon(g, 100, 20);
  drawPoliceIcon(g, 110, 20);
  drawBikeIcon(g, 120, 20, false);
  drawBikeIcon(g, 130, 20, true);
  drawTransitStopIcon(g, 140, 20);
  drawPedestrianSign(g, 150, 20);
  drawPlayerArrow(g, 160, 20, 1.2);
  drawSelectionRing(g, 170, 20);

  assert.equal(g.depth, 0);
  assert.ok(g.ops.filter((op) => op === 'fill').length >= 16);
  assert.ok(g.ops.filter((op) => op === 'stroke').length >= 16);
});
