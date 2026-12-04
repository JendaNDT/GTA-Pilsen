// Vektorové piktogramy pro 2D mapu kreslené v obrazových bodech (ostrý obraz při každém měřítku).
import { ACTIVITY_COLOR } from './activity-sites.js';
import { BIKE_COLOR } from './bike-stations.js';
import { TRANSIT_COLORS } from './map-live.js';

export const ICON_COLORS = {
  landmarkFound: '#f2be5c',
  landmarkHidden: '#a8bac5',
  activity: ACTIVITY_COLOR,
  bike: BIKE_COLOR,
  garage: '#6be0bc',
  ownedCar: '#6be0bc',
  heli: '#7fd0ff',
  police: '#8ccaff',
  transitStop: '#79d4e8',
  transitVehicle: '#edb449',
};

function badgeCircle(g, u, v, r, fill, stroke, lineWidth = 1.6) {
  g.beginPath();
  g.arc(u, v, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = lineWidth;
  g.strokeStyle = stroke;
  g.stroke();
}

export function drawDot(g, u, v, r, color) {
  badgeCircle(g, u, v, r, color, '#15242c', 1.5);
}

export function drawLandmarkIcon(g, u, v, found, zoomed = true) {
  g.save();
  g.translate(u, v);
  if (found) {
    badgeCircle(g, 0, 0, zoomed ? 8 : 6.5, '#262115', ICON_COLORS.landmarkFound, 1.6);
    g.fillStyle = ICON_COLORS.landmarkFound;
    g.beginPath();
    const outer = zoomed ? 4.8 : 3.9,
      inner = outer * 0.45;
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outer : inner;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  } else {
    const r = zoomed ? 6.2 : 4.8;
    badgeCircle(g, 0, 0, r, '#15242ce0', ICON_COLORS.landmarkHidden, 1.4);
    const d = zoomed ? 2.6 : 2;
    g.fillStyle = ICON_COLORS.landmarkHidden;
    g.beginPath();
    g.moveTo(0, -d);
    g.lineTo(d, 0);
    g.lineTo(0, d);
    g.lineTo(-d, 0);
    g.closePath();
    g.fill();
  }
  g.restore();
}

export function drawActivityIcon(g, u, v, site) {
  g.save();
  g.translate(u, v);
  badgeCircle(g, 0, 0, 9.5, '#241a35', ICON_COLORS.activity, 1.8);
  g.strokeStyle = ICON_COLORS.activity;
  g.fillStyle = ICON_COLORS.activity;
  g.lineWidth = 1.5;
  g.lineCap = 'round';
  if (site?.golf) {
    g.beginPath();
    g.moveTo(-2, 4.5);
    g.lineTo(-2, -4.5);
    g.stroke();
    g.beginPath();
    g.moveTo(-2, -4.5);
    g.lineTo(4.5, -2.2);
    g.lineTo(-2, 0.2);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(-2, 4.8, 1.5, 0, Math.PI * 2);
    g.fill();
  } else if (site?.bowling) {
    g.beginPath();
    g.arc(0, 0.5, 4.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#241a35';
    for (const [hx, hy] of [
      [-1.3, -1],
      [1.3, -1],
      [0, 1.2],
    ]) {
      g.beginPath();
      g.arc(hx, hy, 0.95, 0, Math.PI * 2);
      g.fill();
    }
  } else if (site?.targets) {
    g.beginPath();
    g.arc(0, 0, 4.6, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 1.7, 0, Math.PI * 2);
    g.fill();
  } else {
    g.beginPath();
    g.moveTo(-2.5, -3.5);
    g.lineTo(4, 0);
    g.lineTo(-2.5, 3.5);
    g.closePath();
    g.fill();
  }
  g.restore();
}

export function drawGarageIcon(g, u, v) {
  g.save();
  g.translate(u, v);
  badgeCircle(g, 0, 0, 9, '#122c2a', ICON_COLORS.garage, 1.8);
  g.strokeStyle = ICON_COLORS.garage;
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-4.8, -0.5);
  g.lineTo(0, -4.5);
  g.lineTo(4.8, -0.5);
  g.moveTo(-3.6, -0.5);
  g.lineTo(-3.6, 4.2);
  g.lineTo(3.6, 4.2);
  g.lineTo(3.6, -0.5);
  g.stroke();
  g.fillStyle = ICON_COLORS.garage;
  g.fillRect(-1.8, 1.2, 3.6, 3);
  g.restore();
}

export function drawOwnedCarIcon(g, u, v) {
  g.save();
  g.translate(u, v);
  badgeCircle(g, 0, 0, 8.5, '#122c2a', ICON_COLORS.ownedCar, 1.8);
  g.fillStyle = ICON_COLORS.ownedCar;
  g.beginPath();
  g.roundRect(-4.5, -0.5, 9, 4.2, 1.2);
  g.fill();
  g.beginPath();
  g.moveTo(-3.2, -0.5);
  g.lineTo(-2, -3.6);
  g.lineTo(2, -3.6);
  g.lineTo(3.2, -0.5);
  g.closePath();
  g.fill();
  g.fillStyle = '#122c2a';
  g.fillRect(-2.1, -2.7, 4.2, 1.8);
  g.fillRect(-3.6, 0.8, 1.4, 1.2);
  g.fillRect(2.2, 0.8, 1.4, 1.2);
  g.restore();
}

export function drawHeliIcon(g, u, v) {
  g.save();
  g.translate(u, v);
  badgeCircle(g, 0, 0, 8.5, '#122837', ICON_COLORS.heli, 1.8);
  g.strokeStyle = ICON_COLORS.heli;
  g.lineWidth = 1.9;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-2.7, -3.8);
  g.lineTo(-2.7, 3.8);
  g.moveTo(2.7, -3.8);
  g.lineTo(2.7, 3.8);
  g.moveTo(-2.7, 0);
  g.lineTo(2.7, 0);
  g.stroke();
  g.restore();
}

export function drawPoliceIcon(g, u, v) {
  g.save();
  g.translate(u, v);
  badgeCircle(g, 0, 0, 7.5, '#122335', ICON_COLORS.police, 1.6);
  g.strokeStyle = ICON_COLORS.police;
  g.fillStyle = ICON_COLORS.police;
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(0, -4.2);
  g.lineTo(3.4, -2.5);
  g.lineTo(2.9, 1.3);
  g.lineTo(0, 4.2);
  g.lineTo(-2.9, 1.3);
  g.lineTo(-3.4, -2.5);
  g.closePath();
  g.stroke();
  g.beginPath();
  g.arc(0, -0.3, 1.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function drawBikeIcon(g, u, v, compact = false) {
  if (compact) {
    badgeCircle(g, u, v, 4, ICON_COLORS.bike, '#15242c', 1.3);
    return;
  }
  g.save();
  g.translate(u, v);
  badgeCircle(g, 0, 0, 7.5, '#162d20', ICON_COLORS.bike, 1.6);
  g.strokeStyle = ICON_COLORS.bike;
  g.lineWidth = 1.3;
  g.beginPath();
  g.arc(-2.6, 1.9, 1.8, 0, Math.PI * 2);
  g.moveTo(4.4, 1.9);
  g.arc(2.6, 1.9, 1.8, 0, Math.PI * 2);
  g.moveTo(-2.6, 1.9);
  g.lineTo(-0.4, -1.6);
  g.lineTo(2.6, 1.9);
  g.moveTo(-0.4, -1.6);
  g.lineTo(1.7, -1.6);
  g.stroke();
  g.restore();
}

export function drawTransitStopIcon(g, u, v) {
  g.save();
  g.translate(u, v);
  g.fillStyle = '#122c36';
  g.strokeStyle = ICON_COLORS.transitStop;
  g.lineWidth = 1.4;
  g.beginPath();
  g.roundRect(-5.5, -5.5, 11, 11, 3);
  g.fill();
  g.stroke();
  g.fillStyle = ICON_COLORS.transitStop;
  g.fillRect(-3, -2.8, 6, 3.8);
  g.beginPath();
  g.arc(-1.8, 2.5, 1, 0, Math.PI * 2);
  g.arc(1.8, 2.5, 1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function drawPedestrianSign(g, u, v) {
  g.save();
  g.translate(u, v);
  g.fillStyle = '#123d45';
  g.strokeStyle = '#a7f2ed';
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(-8, -9, 16, 19, 4);
  g.fill();
  g.stroke();
  g.fillStyle = '#effffb';
  g.beginPath();
  g.arc(1, -5, 1.5, 0, 2 * Math.PI);
  g.fill();
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 1.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-4, 1);
  g.lineTo(0, -2);
  g.lineTo(3, 1);
  g.lineTo(5, 1);
  g.moveTo(0, -2);
  g.lineTo(-1, 2);
  g.lineTo(3, 7);
  g.moveTo(-1, 2);
  g.lineTo(-4, 7);
  g.stroke();
  g.restore();
}

export function drawPlayerArrow(g, u, v, yaw = 0) {
  g.save();
  g.translate(u, v);
  g.rotate(Math.PI - yaw);
  g.beginPath();
  g.moveTo(0, -11);
  g.lineTo(7, 8);
  g.lineTo(0, 4);
  g.lineTo(-7, 8);
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#17272d';
  g.stroke();
  g.restore();
}

export function drawSelectionRing(g, u, v) {
  g.strokeStyle = '#ffcf70';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(u, v, 12, 0, 2 * Math.PI);
  g.stroke();
  drawDot(g, u, v, 3, '#ffcf70');
}

export function drawTransitVehicleIcon(
  g,
  u,
  v,
  { type = 'bus', ref = '?', yaw = 0, compact = false, selected = false },
) {
  const palette = TRANSIT_COLORS[type] ?? TRANSIT_COLORS.bus;
  if (compact) {
    badgeCircle(g, u, v, selected ? 5.5 : 4, palette.dot, selected ? '#ffffff' : '#15242c', selected ? 1.8 : 1.3);
    return;
  }
  const text = String(ref);
  const w = text.length >= 3 ? 28 : text.length === 2 ? 22 : 18;
  const h = 15;
  g.save();
  g.translate(u, v);
  // Drobná šipka směru jízdy na okraji štítku ve směru pohybu spoje.
  g.save();
  g.rotate(Math.PI - yaw);
  const tip = Math.max(w, h) * 0.5 + 4.5;
  g.beginPath();
  g.moveTo(0, -tip);
  g.lineTo(3.8, -tip + 5.2);
  g.lineTo(-3.8, -tip + 5.2);
  g.closePath();
  g.fillStyle = selected ? '#ffffff' : palette.stroke;
  g.fill();
  g.lineWidth = 1.1;
  g.strokeStyle = '#132028';
  g.stroke();
  g.restore();

  g.fillStyle = palette.fill;
  g.strokeStyle = selected ? '#ffffff' : palette.stroke;
  g.lineWidth = selected ? 2.1 : 1.5;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, 4);
  g.fill();
  g.stroke();

  g.font = '700 10.5px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = palette.text;
  g.fillText(text, 0, 0.5);
  g.restore();
}

export function drawPolicePatrolIcon(g, u, v, yaw = 0) {
  g.save();
  g.translate(u, v);
  // Modro-červený policejní maják po obvodu kruhu.
  g.beginPath();
  g.arc(0, 0, 9.5, 0, Math.PI * 2);
  g.fillStyle = '#121d2b';
  g.fill();
  g.lineWidth = 2.6;
  g.beginPath();
  g.arc(0, 0, 9.2, Math.PI / 2, (Math.PI * 3) / 2);
  g.strokeStyle = '#4da8ff';
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 9.2, -Math.PI / 2, Math.PI / 2);
  g.strokeStyle = '#ff5757';
  g.stroke();
  // Šipka směru jízdy hlídky.
  g.rotate(Math.PI - yaw);
  g.beginPath();
  g.moveTo(0, -6.2);
  g.lineTo(4.4, 4.6);
  g.lineTo(0, 2.2);
  g.lineTo(-4.4, 4.6);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
  g.restore();
}
