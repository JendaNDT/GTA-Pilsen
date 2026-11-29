// Vzdálenost k nejbližšímu bodu dlaždice zahrne i úzký výsek na okraji kruhu.
export const START_RADIUS = 1000;

export function inStartArea(x, z, centerX, centerZ, size) {
  const dx = Math.max(0, Math.abs(centerX - x) - size / 2);
  const dz = Math.max(0, Math.abs(centerZ - z) - size / 2);
  return dx * dx + dz * dz <= START_RADIUS * START_RADIUS;
}

// Původní jízdní obdélník na náměstí Republiky. Přibližuje hlavní dlážděnou plochu
// OSM ve vrstvě PLAZA; skutečný mnohoúhelník má šikmé okraje a přesahuje dále na jih.
export const SQUARE_PAVING = Object.freeze({
  west: -66,
  east: 75,
  north: -60,
  south: 68,
});

export function onSquarePaving(x, z) {
  return x > SQUARE_PAVING.west && x < SQUARE_PAVING.east && z > SQUARE_PAVING.north && z < SQUARE_PAVING.south;
}
