// Místa se vyhodnocují v pořadí registrace. Předchozí kontakt může posunout další dotaz.
export function intersectsSite(box, minX, minZ, maxX, maxZ) {
  return minX <= box.max.x && maxX >= box.min.x && minZ <= box.max.z && maxZ >= box.min.z;
}

const customShape = { contact: () => false, surface: () => -Infinity, ray: () => 1 };

export class SiteRegistry {
  constructor(buildingCount = 0) {
    this.buildingCount = buildingCount;
    this.contacts = [];
    this.surfaces = [];
    this.rays = [];
    this.buildings = new Map();
    this.byTile = new Map();
  }

  register(site) {
    if (site.contact) this.contacts.push(site);
    if (site.surface) this.surfaces.push(site);
    if (site.ray) this.rays.push(site);
    if (site.ownsBuilding) {
      // U skupiny budov vyhodnotíme vlastnictví jednou. Dotazy za jízdy používají stejný index.
      for (let i = 0; i < this.buildingCount; i++) {
        if (site.ownsBuilding(i)) this.buildings.set(i, site.building ?? customShape);
      }
    } else if (site.building) this.buildings.set(site.building.id, site.building);
    for (const tile of site.tiles) {
      if (!this.byTile.has(tile)) this.byTile.set(tile, []);
      this.byTile.get(tile).push(site);
    }
  }

  contact(hit, r, y, yTop) {
    let moved = false;
    for (const site of this.contacts) {
      if (intersectsSite(site.bounds, hit.x - r, hit.z - r, hit.x + r, hit.z + r) && site.contact(hit, r, y, yTop))
        moved = true;
    }
    return moved;
  }

  surface(x, z, maxY) {
    let top = -Infinity;
    for (const site of this.surfaces) {
      if (intersectsSite(site.bounds, x, z, x, z)) top = Math.max(top, site.surface(x, z, maxY));
    }
    return top;
  }

  ray(x0, z0, x1, z1, y) {
    const minX = Math.min(x0, x1),
      minZ = Math.min(z0, z1),
      maxX = Math.max(x0, x1),
      maxZ = Math.max(z0, z1);
    let nearest = 1;
    for (const site of this.rays) {
      if (intersectsSite(site.bounds, minX, minZ, maxX, maxZ)) nearest = Math.min(nearest, site.ray(x0, z0, x1, z1, y));
    }
    return nearest;
  }

  build(tile, chunk, context) {
    const sites = this.byTile.get(tile);
    if (sites) for (const site of sites) site.build?.(tile, chunk, context);
  }
  dispose(chunk, context) {
    const sites = this.byTile.get(chunk.ci);
    if (sites) for (const site of sites) site.dispose?.(chunk, context);
    if (chunk.siteParts) {
      for (const visual of chunk.siteParts) context.world.breakables.detach(visual);
      chunk.siteParts.length = 0;
    }
  }
}
