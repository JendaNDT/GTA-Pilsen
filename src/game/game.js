// Řízení hry: stav hráče, kamera, pravidla (hledanost, zdraví, peníze), ukládání.
import { effectsRandom, simulationRandom } from './random.js';
import { CABIN_SERVICES, PILOT_TRIP, TramCabin } from './tram-cabin.js';
import { arrestDestination } from './police-stations.js';
import { wheelTrail } from '../fx/wheel-trails.js';
import { NightLights } from '../world/night-lights.js';
import { Particles } from '../fx/particles.js';
import { restorePanels } from '../entities/damage.js';
import { CarFragments } from '../physics/car-fragments.js';
import { DebrisBudget } from '../physics/debris.js';
import { LampBodies } from '../physics/lamp-bodies.js';
import { TrafficFurnitureBodies } from '../physics/traffic-furniture.js';
import { Water } from '../physics/water.js';
import { Falls } from './falls.js';
import { HelicopterBody } from '../physics/heli.js';
import { TransitBodies } from '../physics/transit-bodies.js';
import { TrafficBodies } from '../physics/traffic-bodies.js';
import { PlayerVehicle } from '../physics/vehicle.js';
import { cameraRailFraction } from '../world/camera-railings.js';
import { TileColliders } from '../physics/colliders.js';
import { CollisionView } from '../physics/debug.js';
import * as THREE from 'three/webgpu';
import {
  QUALITY,
  RC,
  DRIVABLE_MAX,
  IS_TOUCH,
  IS_MOBILE,
  DEBUG,
  PARAMS,
  DEFAULT_QUALITY,
  QUALITY_OVERRIDE,
  SAVED_GRAPHICS,
  applyQualityProfile,
} from '../config.js';
import { World } from '../world/world.js';
import { TUNNEL_HEIGHT } from '../world/tunnels.js';
import { ChunkManager } from '../world/chunks.js';
import { Environment } from '../world/scene.js';
import { createPostFX } from '../world/postfx.js';
import { env } from '../world/materials.js';
import { waterLevelAt } from '../world/water-profile.js';
import { latestWaterRipple, waterRipples } from '../world/water-optics.js';
import { VehicleManager, Car, wrapAngle } from '../entities/vehicles.js';
import { snowDepth, weatherFog, cloudCover } from '../world/weather-surfaces.js';
import { Precipitation } from '../fx/precipitation.js';
import { Weather } from '../world/weather.js';
import { dirtLevel } from '../entities/car-appearance.js';
import { addCarLight, CAR_TYPES, setCarAppearanceQuality } from '../entities/models.js';
import { Player, PedManager } from '../entities/player.js';
import { TRANSIT_NAME, TransitManager } from '../entities/transit.js';
import { Heli } from '../entities/heli.js';
import { Hud } from './hud.js';
import { Jobs } from './missions.js';
import { Activities } from './activities.js';
import { SharedBikes } from './shared-bikes.js';
import { BIKE_COLOR } from './bike-stations.js';
import { Garage } from './garage.js';
import { Shifts } from './shift.js';
import { GameAudio } from './audio.js';
import { input, pollInput, endFrame } from './input.js';
import { GameClock, HOUR_SECONDS, formatDay, parseDay } from './clock.js';
import { roadWear } from '../world/road-surface.js';
import { TrafficRhythm } from './traffic-rhythm.js';
import { readSave, SAVE_KEY } from './save-data.js';
import { automaticQuality, PROFILES, resolutionScale } from './graphics-quality.js';
import { profilePixelRatio } from '../world/image-quality.js';
import { clamp } from '../util/math.js';
import { escapeHtml } from '../util/html.js';

const _road = {};
const _v = new THREE.Vector3();
const START = { x: -42, z: 52 };

export class Game {
  constructor(renderer, data, physics) {
    this.physics = physics;
    this.steering = 'arcade';
    this.freeLook = false;
    this.heliAssist = true;
    this.driver = null;
    this.falls = new Falls(this);
    this.water = new Water(physics);
    this.waterRipple = 0;
    latestWaterRipple.value = -10;
    for (const ripple of waterRipples) ripple.set(0, 0, -10, 0);
    this.trafficBodies = new TrafficBodies(physics, QUALITY);
    this.transitBodies = new TransitBodies(physics);
    this.weather = new Weather(DEBUG ? PARAMS.get('weather') : null);
    this.tireSurface = (x, z) => {
      const grip = this.weather.surfaceGrip(x, z);
      if (x > -66 && x < 75 && z > -60 && z < 68) return 0.9 * grip;
      const w = this.world;
      if (w.onRoad(x, z)) return (w.r.cls[w._tmpRoad.road] >= RC.TRACK ? 0.6 : 1) * grip;
      return (w.isSoft(x, z) ? 0.5 : 0.6) * grip;
    };
    this.pedHits = new Map();
    physics.onPedContact = (walker, vehicle) => {
      const id = walker.GetID().GetIndexAndSequenceNumber();
      const inner = this.player.character?.character.GetInnerBodyID().GetIndexAndSequenceNumber();
      const ped = id === inner ? this.player : this.trafficBodies.owners.get(id);
      const carID = vehicle.GetID().GetIndexAndSequenceNumber();
      const car =
        carID === this.driver?.body.GetID().GetIndexAndSequenceNumber()
          ? this.car
          : this.trafficBodies.carForBody(carID);
      if (ped && car) this.queuePedHit(ped, car, vehicle.GetLinearVelocity());
    };
    physics.onImpact = (first, second, impulse, manifold) => {
      this.colliders.roadFurniture.bump(first, second, impulse);
      this.lampBodies.contact(first, second, impulse);
      this.trafficFurniture.contact(first, second, impulse);
      this.driver?.recordImpact(first, second, impulse, manifold);
      this.trafficBodies.recordImpact(first, second, impulse, manifold);
      const flight = this.heli?.physical;
      if (flight) {
        const id = flight.body.GetID().GetIndexAndSequenceNumber();
        if (first.GetID().GetIndexAndSequenceNumber() === id || second.GetID().GetIndexAndSequenceNumber() === id) {
          flight.impact = Math.max(flight.impact, impulse / 2500);
        }
      }
    };
    physics.step = (dt) => {
      this.transit.update(dt, this.focus, this.vehicles.cars, this.mode === 'foot', this.clock, input);
      const start = DEBUG ? performance.now() : 0;
      this.cabin?.walk(dt, input.moveX, input.moveY);
      this.transitBodies.update(this.transit.vehicles, this.focus, dt);
      this.trafficBodies.drive(this, dt);
      for (const h of this.helis) {
        if (!h.physical) continue;
        h.spinRotor(dt);
        h.physical.drive(dt, input.moveY, input.moveX, input.lift, this.heliAssist);
      }
      this.driver?.drive(dt, input.moveY, input.moveX, input.handbrake, this.steering === 'arcade', this.tireSurface);
      if (this.mode === 'foot' && !this.activities.golf.ball && !this.falls.active.has(this.player)) {
        const fx = Math.sin(this.camYaw),
          fz = Math.cos(this.camYaw);
        const dx = fx * input.moveY - fz * input.moveX,
          dz = fz * input.moveY + fx * input.moveX;
        const { player } = this;
        const wasWet = player.waterContact;
        const speed = Math.hypot(player.vx, player.vy, player.vz);
        this.fallDamage += player.update(dt, dx, dz, input.runAmount, input.handbrake);
        if (!wasWet && player.waterContact && speed > 1.25) {
          this.splashWater(player, player.water.level, Math.min(0.85, speed / 8));
        }
        // Virtuální kapsle může ustoupit před kapotou ještě před dotykem vnitřního tělesa.
        const contacts = this.player.character.character.GetActiveContacts();
        for (let i = 0; i < contacts.size(); i++) {
          const contact = contacts.at(i);
          if (!contact.mHadCollision) continue;
          const car = this.trafficBodies.carForBody(contact.mBodyB.GetIndexAndSequenceNumber());
          if (car) this.queuePedHit(this.player, car, contact.mLinearVelocity);
        }
      }
      if (this.mode === 'bike') this.bikes.step(dt, input);
      if (this.driver) this.stepWater(this.driver, dt);
      for (const vehicle of this.trafficBodies.dynamic.values()) this.stepWater(vehicle, dt);
      physics.engine.Step(dt, 1);
      this.activities.golf.ball?.step(dt);
      const budget = physics.debris.step(20);
      const roadBudget = this.colliders.roadFurniture.step(this.clock.now, budget);
      const remaining = this.trafficFurniture.step(this.clock.now, roadBudget);
      const panelBudget = this.lampBodies.step(this.clock.now, remaining);
      this.fragments.step(panelBudget, this.focus);
      this.driver?.read();
      this.trafficBodies.read(this);
      for (const h of this.helis)
        if (h.physical) {
          h.physical.read();
          const impact = h.physical.impact;
          h.physical.impact = 0;
          if (h === this.heli && impact > 5 && !h.physical.impactCooldown) {
            h.physical.impactCooldown = 0.45;
            this.audio.crash(impact, h);
            this._hurt(impact * 3);
          }
        }
      this.falls.step(dt);
      if (DEBUG) physics.lastStepMs = performance.now() - start;
    };
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.particles = new Particles(this.scene, renderer, () => QUALITY.particles);
    this.fragments = new CarFragments(physics, this.scene);
    physics.onCarFragment = this.fragments.queue.bind(this.fragments);
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, QUALITY.view * 1.35);
    const view = new THREE.Frustum(),
      matrix = new THREE.Matrix4(),
      sphere = new THREE.Sphere();
    physics.debris = new DebrisBudget(
      () => QUALITY.debris,
      (body) => {
        matrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
        view.setFromProjectionMatrix(matrix, this.camera.coordinateSystem, this.camera.reversedDepth);
        const p = body.GetPosition();
        sphere.center.set(p.GetX(), p.GetY(), p.GetZ());
        sphere.radius = body.GetShape().GetInnerRadius() + 3;
        return view.intersectsSphere(sphere);
      },
    );
    let nextSparks = 0;
    physics.onMetalScrape = (x, y, z) => {
      if (this.time < nextSparks || Math.hypot(x - this.focus.x, z - this.focus.z) > 90) return;
      nextSparks = this.time + 0.08;
      this.particles.emit('sparks', x, y, z, 4);
    };
    this.propertyHits = new Set();
    this.lastPropertyHit = -Infinity;
    physics.onFurnitureDamage = (fixture, hit, material) => {
      this.particles.emit(
        material === 'metal' ? 'sparks' : material === 'stone' ? 'dust' : 'glass',
        fixture.x,
        fixture.y + 0.6,
        fixture.z,
        12,
      );
      this.audio.crash(Math.max(4, hit.impulse / 900), fixture, material);
      if (hit.car !== this.driver?.body.GetID().GetIndexAndSequenceNumber()) return;
      if (this.time - this.lastPropertyHit > 5) this.propertyHits.clear();
      this.lastPropertyHit = this.time;
      if (this.propertyHits.has(fixture.id)) return;
      this.propertyHits.add(fixture.id);
      if (this.propertyHits.size === 1 || this.propertyHits.size % 3 === 0) {
        this.addWanted(1, 'Poškození veřejného majetku', { separateEvent: true });
      }
    };
    this.world = new World(data);
    const trailRoad = {};
    this.particles.wheelSurface = (x, z, y) => wheelTrail(this.world, x, z, y, env.wetPaving.value, trailRoad);
    if (this.world.tunnels.length) {
      this.tunnelLight = new THREE.PointLight(0xffe0b0, 35, 22);
      this.tunnelLight.visible = false;
      this.scene.add(this.tunnelLight);
    }
    this.nightLights = QUALITY.pointLights
      ? new NightLights(renderer, this.scene, QUALITY.pointLights, QUALITY.headLights)
      : null;
    this.precipitation = new Precipitation(this.scene);
    this.env = new Environment(this.scene, renderer);
    this.postfx = createPostFX(renderer, this.scene, this.camera, this.world, this.env);
    this.chunks = new ChunkManager(
      this.scene,
      this.world,
      renderer,
      data.heritage,
      data.orthophotoSources,
      data.soundPlaces,
    );
    this.lampBodies = new LampBodies(physics, this.world.breakables, this.scene);
    this.trafficFurniture = new TrafficFurnitureBodies(physics, this.world, this.scene);
    this.colliders = new TileColliders(
      physics,
      this.world,
      data,
      DEBUG ? new CollisionView(this.scene) : null,
      this.lampBodies,
      this.trafficFurniture,
    );
    physics.onRailingHit = (rail, car, subshape, impulse) =>
      this.colliders.roadFurniture.contact(rail, car, subshape, impulse);
    this.hud = new Hud(this.world);
    this.soundPlaces = data.soundPlaces;
    this.particles.weirs = data.soundPlaces.map(([x, z]) => [x, this.world.heightAt(x, z), z]);
    this.audio = new GameAudio(this);
    this.vehicles = new VehicleManager(this.scene, this.world, this);
    this.peds = new PedManager(this.scene, this.world, this);
    this.transit = new TransitManager(this.scene, this.world, this, data.timetable, data.stopSurvey?.platforms);
    this.clock = new GameClock();
    this.trafficRhythm = new TrafficRhythm(this.world, data.trafficProfiles, this.transit.timetable);
    this.chunks.roadWear = roadWear(this.world, this.trafficRhythm.measured);
    this.clockVisible = true;
    this.orthophotoEnabled = true;
    this.flareEnabled = this.motionEnabled = false;
    this.fullscreenEnabled = true;
    this.player = new Player(this.scene, this.world, physics, this.colliders);
    // vrtulníky: heliporty z mapy (FN Lochotín, pivovar, Bory) a jeden na náměstí Republiky
    this.helis = [
      [106, -1596],
      [984, -396],
      [-266, 1314],
      [48, 52],
    ].map(([x, z], i) => {
      const p = this._heliSpot(x, z);
      return new Heli(this.scene, this.world, p.x, p.z, i * 1.3);
    });
    this.mode = 'foot';
    this.car = null;
    this.heli = null;
    this.ride = null;
    this.focus = this.player;
    this.money = 500;
    this.wanted = 0;
    this.cool = 0;
    this.bust = 0;
    this.pursuitOffence = null;
    this.stats = {};
    this.time = 0;
    this.envTimer = 0;
    this.placeTimer = 0;
    this.promptTimer = 0;
    this.saveTimer = 20;
    this.camYaw = 2.4;
    this.camPitch = 0.3;
    this.zoom = 1;
    this.camDist = 6;
    this.lookIdle = 9;
    this.camMode = 0;
    this.shake = 0;
    this.crashCool = 0;
    this.wantedCool = 0;
    this.paused = true;
    this.mapOpen = false;
    this.graphics = { ...SAVED_GRAPHICS };
    this.graphicsOverride = QUALITY_OVERRIDE;
    this.graphicsBusy = false;
    this.graphicsTime = 0;
    this.resolutionTime = 0;
    this.resolutionScale = 1;
    this.pixelRatio = Math.min(devicePixelRatio || 1, profilePixelRatio(QUALITY.pixelRatio, IS_MOBILE));
    this.garage = new Garage(this);
    this.jobs = new Jobs(this);
    this.shifts = new Shifts(this);
    this.activities = new Activities(this);
    this.bikes = new SharedBikes(this);
    this.saveEnabled = true;
    this._load();
    this.applyOptics();
    this.chunks.setOrthophotoEnabled(this.orthophotoEnabled);
    this.player.yaw = this.camYaw;
    if (!this.car) this._spawnStarterCar();
    this.hud.money(this.money);
    this.syncClock(true);
    if (DEBUG) window.__game = this;
  }

  get hour() {
    return this.clock.hour;
  }

  stepWater(vehicle, dt) {
    if (!this.water.step(vehicle, this.world, dt)) return;
    const { car } = vehicle;
    this.audio.splash(car);
    const speed = Math.hypot(car.vx, car.vz, vehicle.body.GetLinearVelocity().GetY());
    if (speed > 0.5) this.splashWater(car, this.water.surface.level, Math.min(1, 0.3 + speed / 14));
  }

  splashWater(entity, level, strength) {
    const { x, z } = entity;
    if (!QUALITY.waterDetail || !this.world.improvedWater) return;
    waterRipples[this.waterRipple % waterRipples.length].set(x, z, this.time, strength);
    this.waterRipple++;
    latestWaterRipple.value = this.time;
    this.particles.emit('spray', x, level + 0.05, z, Math.ceil(13 * strength));
  }

  setClock(date, hour) {
    const day = date === null ? this.clock.day : parseDay(date);
    if (day === null || !Number.isFinite(hour) || hour < 0 || hour >= 24) return false;
    if (this.shifts.active) this.shifts.end('interrupted', 'Změna herního času');
    this.clock.set(day, hour);
    this.syncClock(true);
    return true;
  }

  usePragueTime() {
    if (this.shifts.active) this.shifts.end('interrupted', 'Změna herního času');
    this.clock.setPrague();
    this.syncClock(true);
  }

  syncClock(reposition = false) {
    const repaired = this.lampBodies.repair(this.clock.now);
    this.trafficFurniture.repair(repaired);
    this.colliders.roadFurniture.repair(repaired);
    if (reposition) {
      if (this.env.clouds) this.env.clouds.valid = false;
      this.postfx?.resetHistory();
      if (this.ride) this._alight(true);
      this.audio.resetWorld();
      this.transit.reset(this.clock, this.focus);
      this.placeTimer = 0;
      this.vehicles.spawnTimer = 0;
      this.peds.resetStationDepartures();
      this.peds.timer = 0;
    }
    this.chunks.heritage.updateTime(this.hour, 0);
    this.updateWeather();
    this.env.setHour(this.hour, this.clock.day);
    this.hud.clock(this.clock, this.clockVisible);
    this.updateDepartures();
    this.envTimer = 0.4;
  }

  applyOptics() {
    this.env.setFlare(this.flareEnabled);
    if (this.postfx) this.postfx.motion.value = this.motionEnabled;
  }

  updateWeather() {
    this.weather.update(this.clock.now);
    snowDepth.value = this.weather.snow;
    weatherFog.value = this.weather.fog;
    const variable = this.weather.mode !== 'clear';
    cloudCover.value = variable ? this.weather.cloud : 0.41;
    if (this.env.clouds) this.env.clouds.enabled.value = variable;
    env.wetPaving.value = PARAMS.get('wet') === '1' ? 1 : this.weather.wet;
  }

  setWeatherMode(mode) {
    this.weather.mode = mode === 'clear' ? 'clear' : 'variable';
    this.updateWeather();
    this.env.setHour(this.hour, this.clock.day);
    this.save();
  }

  setClockVisible(visible) {
    this.clockVisible = visible;
    this.hud.clock(this.clock, visible);
    this.save();
  }

  setSoundEnabled(enabled) {
    this.audio.setMuted(!enabled);
    this.save();
  }

  setOrthophotoEnabled(enabled) {
    this.orthophotoEnabled = enabled;
    this.chunks.setOrthophotoEnabled(enabled);
    this.save();
  }

  updateDepartures() {
    if (this.mode !== 'foot') return this.hud.departures(null);
    const { x, z } = this.player,
      { timetable, active } = this.transit;
    const board = this.world.transitStops.nearest(x, z);
    const stop = board >= 0 ? board : timetable.nearest(x, z);
    this.hud.departures(stop >= 0 ? timetable.departuresAt(stop, this.clock, undefined, active) : null);
  }

  // ----------------------------------------------------------- ukládání ----
  _load() {
    const s = readSave();
    let x = START.x,
      z = START.z,
      activityReturn;
    if (s) {
      if (s.pursuit) {
        this.wanted = s.pursuit.stars;
        this.pursuitOffence = { reason: s.pursuit.reason, serious: s.pursuit.serious };
      }
      this.money = s.money ?? 500;
      this.stats = s.stats || {};
      const day = s.clockMode === 'manual' ? parseDay(s.date) : null;
      if (day !== null && Number.isFinite(s.hour) && s.hour >= 0 && s.hour < 24) this.clock.set(day, s.hour);
      this.clockVisible = s.v === 1 || s.clockVisible !== false;
      this.particles.enabled = s.particlesEnabled !== false;
      this.flareEnabled = s.flareEnabled === true;
      this.motionEnabled = s.motionEnabled === true;
      this.fullscreenEnabled = s.fullscreenEnabled !== false;
      this.falls.enabled = s.fallsEnabled !== false;
      this.weather.mode = s.weatherMode === 'clear' ? 'clear' : 'variable';
      this.orthophotoEnabled = s.orthophotoEnabled !== false;
      this.audio.setMuted(s.soundEnabled === false);
      const w = this.world;
      if (
        Number.isFinite(s.x) &&
        Number.isFinite(s.z) &&
        s.x >= w.playMinX &&
        s.x <= w.playMaxX &&
        s.z >= w.playMinZ &&
        s.z <= w.playMaxZ
      ) {
        x = clamp(s.x, w.playMinX + 20, w.playMaxX - 20);
        z = clamp(s.z, w.playMinZ + 20, w.playMaxZ - 20);
      }
      const found = new Set(s.found || []);
      for (const lm of this.jobs.landmarks) lm.found = found.has(lm.name);
      this.freeLook = s.freeLook === true;
      this.heliAssist = s.heliAssist !== false;
      this.steering = s.steering === 'realistic' ? 'realistic' : 'arcade';
      this.garage.load(s.garage);
      this.jobs.load(s.job);
      this.shifts.load(s.shift);
      activityReturn = this.activities.load(s.activity);
      this.bikes.load(s.bikeShare);
      if (activityReturn) ({ x, z, yaw: this.camYaw } = activityReturn);
      this.hasSave = true;
    }
    const p = this._clearSpot(x, z, 0.6);
    this.player.place(p.x, p.z);
    if (this.hasSave && !activityReturn) this._restoreCar(s.car);
  }

  _restoreCar(saved) {
    const w = this.world;
    if (
      !saved ||
      !Object.hasOwn(CAR_TYPES, saved.model) ||
      ![saved.x, saved.z, saved.y, saved.yaw].every(Number.isFinite) ||
      saved.x < w.playMinX ||
      saved.x > w.playMaxX ||
      saved.z < w.playMinZ ||
      saved.z > w.playMaxZ
    )
      return;
    const owned = saved.owned === true ? this.garage.owned : null;
    if (saved.owned === true && owned?.model !== saved.model) return;
    const car = new Car(saved.model, Number.isInteger(saved.color) ? saved.color : 0xc8922e);
    car.place(saved.x, saved.z, saved.yaw, saved.y);
    car.dirt = dirtLevel(owned?.dirt ?? saved.dirt);
    car.health = owned?.health ?? (Number.isFinite(saved.health) ? clamp(saved.health, 0, 100) : 100);
    if (owned) {
      restorePanels(car, owned.damage);
      car.upgrades = owned.upgrades;
      this.garage.active = car;
    }
    this._enterCar(this.vehicles.add(car));
  }

  _writeSave(changes = {}) {
    if (!this.saveEnabled) return false;
    try {
      const f = this.cabin?.platform ?? this.focus;
      const tube = this.world.tunnelAt(f.x, f.z, f.y);
      const safe = tube?.inside
        ? tube.tunnel.portals
            .map((p) => p.outside)
            .reduce((a, b) => (Math.hypot(a.x - f.x, a.z - f.z) < Math.hypot(b.x - f.x, b.z - f.z) ? a : b))
        : f;
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({
          v: 2,
          money: this.money,
          date: formatDay(this.clock.day),
          hour: this.hour,
          clockVisible: this.clockVisible,
          clockMode: this.clock.followsPrague ? 'prague' : 'manual',
          freeLook: this.freeLook,
          soundEnabled: !this.audio.muted,
          orthophotoEnabled: this.orthophotoEnabled,
          flareEnabled: this.flareEnabled,
          motionEnabled: this.motionEnabled,
          fullscreenEnabled: this.fullscreenEnabled,
          weatherMode: this.weather.mode,
          particlesEnabled: this.particles.enabled,
          fallsEnabled: this.falls.enabled,
          graphics: this.graphics,
          steering: this.steering,
          heliAssist: this.heliAssist,
          car:
            this.mode === 'car'
              ? {
                  model: f.typeId,
                  color: f.color,
                  x: f.x,
                  z: f.z,
                  y: f.y,
                  yaw: f.yaw,
                  health: f.health,
                  dirt: f.dirt,
                  owned: f === this.garage.active,
                }
              : null,
          pursuit: this.wanted && this.pursuitOffence ? { stars: this.wanted, ...this.pursuitOffence } : null,
          stats: this.stats,
          x: this.cabin ? safe.x : Math.round(safe.x),
          z: this.cabin ? safe.z : Math.round(safe.z),
          found: this.jobs.landmarks.filter((l) => l.found).map((l) => l.name),
          garage: this.garage.snapshot(),
          job: this.jobs.snapshot(),
          shift: this.shifts.snapshot(),
          activity: this.activities.snapshot(),
          bikeShare: this.bikes.snapshot(),
          ...changes,
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  save() {
    return this._writeSave();
  }

  get saveError() {
    return 'Uložení selhalo. Uvolni místo v úložišti prohlížeče a zkus to znovu.';
  }

  /** Peníze, statistiky a související stav patří do jednoho uloženého záznamu. */
  commitAccount({
    money = this.money,
    stats = this.stats,
    garage = this.garage.snapshot(),
    job = this.jobs.snapshot(),
    shift = this.shifts.snapshot(),
    activity = this.activities.snapshot(),
  }) {
    if (!this._writeSave({ money, stats, garage, job, shift, activity })) return false;
    this.money = money;
    this.stats = stats;
    this.garage.owned = garage;
    this.hud.money(money);
    return true;
  }

  clearSave() {
    if (!this.saveEnabled) return false;
    try {
      localStorage.removeItem(SAVE_KEY);
      this.saveEnabled = false;
      return true;
    } catch {
      return false;
    }
  }

  /** Najde poblíž volné místo (mimo budovy a vodu). */
  _clearSpot(x, z, r) {
    const w = this.world;
    for (let ring = 0; ring < 14; ring++) {
      for (let a = 0; a < (ring ? 8 : 1); a++) {
        const px = x + Math.cos(a * 0.785) * ring * 4,
          pz = z + Math.sin(a * 0.785) * ring * 4;
        if (w.buildingAt(px, pz) < 0 && !w.blocked(px, pz, r + 0.4) && !w.isWater(px, pz)) return { x: px, z: pz };
      }
    }
    const rd = w.nearestRoad(x, z, 300, DRIVABLE_MAX, 0, _road);
    return rd ? { x: rd.x, z: rd.z } : { x, z };
  }

  /** Místo pro vrtulník: mimo vozovku a s volným okolím (na střeše heliportu zůstane, kde je). */
  _heliSpot(x, z) {
    const w = this.world;
    if (w.buildingAt(x, z) >= 0) return { x, z };
    for (let ring = 0; ring < 10; ring++) {
      for (let a = 0; a < (ring ? 8 : 1); a++) {
        const px = x + Math.cos(a * 0.785) * ring * 6,
          pz = z + Math.sin(a * 0.785) * ring * 6;
        const r = w.nearestRoad(px, pz, 14, DRIVABLE_MAX, 0, _road);
        if (r && r.dist < w.r.w[r.road] / 2 + 5) continue;
        if (w.buildingAt(px, pz) < 0 && !w.blocked(px, pz, 6, 0.2, 3) && !w.isWater(px, pz)) return { x: px, z: pz };
      }
    }
    return { x, z };
  }

  _spawnStarterCar() {
    const w = this.world,
      p = this.player;
    const r = w.nearestRoad(p.x, p.z, 120, RC.LIVING, RC.TERTIARY, {});
    if (!r) return;
    const type = CAR_TYPES.hatch;
    const owner = w.chunkIndex(r.x, r.z),
      col = owner % w.cols,
      row = Math.floor(owner / w.cols);
    const lamps = [];
    // Vůz se parkuje dřív, než se do scény načtou stožáry z okolních dlaždic.
    for (let j = Math.max(0, row - 1); j <= Math.min(w.rows - 1, row + 1); j++) {
      for (let i = Math.max(0, col - 1); i <= Math.min(w.cols - 1, col + 1); i++) {
        lamps.push(...w.lampsInTile(j * w.cols + i));
      }
    }
    const off = w.r.w[r.road] / 2 + 0.8;
    for (const shift of [0, 6, -6, 12, -12, 18, -18]) {
      const at = shift ? w.nearestRoad(r.x + r.dx * shift, r.z + r.dz * shift, 5, RC.LIVING, RC.TERTIARY, {}) : r;
      if (!at || at.road !== r.road) continue;
      const x = at.x - at.dz * off,
        z = at.z + at.dx * off;
      if (w.blocked(x, z, 2.2, 0.3, 1.5) || w.isWater(x, z)) continue;
      const y = w.heightAt(x, z);
      // Před nárazníkem nech místo, aby řidič mohl od obrubníku vyjet.
      const lampInPath = lamps.some((lamp) => {
        const dx = lamp.x - x,
          dz = lamp.z - z;
        const along = dx * at.dx + dz * at.dz;
        return (
          lamp.y < y + type.h &&
          lamp.y + lamp.height > y &&
          along > -type.len / 2 - 0.15 &&
          along < type.len / 2 + 8 &&
          Math.abs(dx * at.dz - dz * at.dx) < type.wid / 2 + 0.35
        );
      });
      if (lampInPath) continue;
      const car = this.vehicles.add(new Car('hatch', 0xc8922e));
      car.mode = 'parked';
      car.place(x, z, Math.atan2(at.dx, at.dz));
      this.player.lastCar = car;
      return;
    }
  }

  // -------------------------------------------------------------- akce ----
  addMoney(n) {
    this.money = Math.max(0, this.money + n);
    this.hud.money(this.money);
  }

  addWanted(n, reason, { separateEvent = false, serious = false } = {}) {
    // Srážka s chodcem se do důvodu zatčení započítá i během prodlevy mezi hvězdami.
    if (serious || !this.pursuitOffence) this.pursuitOffence = { reason, serious };
    this.cool = 0;
    if (this.wantedCool > 0 && !separateEvent && this.wanted > 0) return;
    this.wantedCool = 2.5;
    const before = this.wanted;
    this.wanted = Math.min(5, this.wanted + n);
    if (this.wanted > before) this.hud.toast(`${reason} – jde po tobě policie!`, 'bad');
  }

  _enterCar(car) {
    const p = this.player;
    if (car.mode === 'ai' || car.mode === 'police') {
      const lx = Math.cos(car.yaw),
        lz = -Math.sin(car.yaw);
      this.peds.spawnAt(
        car.x + lx * (car.type.wid / 2 + 0.7),
        car.z + lz * (car.type.wid / 2 + 0.7),
        car.yaw + Math.PI / 2,
      );
      this.hud.toast(car.typeId === 'police' ? 'Ukrást policejní auto? Odvážné.' : '„Hej! To je moje auto!“');
      if (car.typeId === 'police') this.addWanted(2, 'Krádež policejního vozu');
      else if (simulationRandom() < 0.6) this.addWanted(1, 'Krádež auta');
      car.vx = Math.sin(car.yaw) * car.speed;
      car.vz = Math.cos(car.yaw) * car.speed;
    }
    car.mode = 'player';
    car.wasAI = false;
    car.noDriver = true;
    this.car = car;
    this.mode = 'car';
    this.focus = car;
    p.setWalking(false);
    p.mesh.visible = false;
    p.lastCar = car;
    this.lookIdle = 9;
    this.audio.door(car);
  }

  _exitCar() {
    const car = this.car,
      p = this.player,
      w = this.world;
    if (!car.floodTime && Math.abs(car.speed) > 5) {
      this.hud.toast('Nejdřív zpomal.');
      return;
    }
    const lx = Math.cos(car.yaw),
      lz = -Math.sin(car.yaw);
    const off = car.type.wid / 2 + 0.75;
    let x = car.x + lx * off,
      z = car.z + lz * off;
    if (w.collideCircle(x, z, 0.4, car.y + 0.2, car.y + 1.7)) {
      x = car.x - lx * off;
      z = car.z - lz * off;
      if (w.collideCircle(x, z, 0.4, car.y + 0.2, car.y + 1.7)) {
        x = w.hit.x;
        z = w.hit.z;
      }
    }
    car.mode = 'loose';
    car.rest = 0;
    car.noDriver = true;
    car.wasAI = false;
    this.car = null;
    this.mode = 'foot';
    this.focus = p;
    p.yaw = car.yaw;
    if (car.floodTime && w.isWater(x, z)) {
      p.place(x, z, waterLevelAt(w, x, z, w.heightAt(x, z)));
      p.setWalking(true);
      p.mesh.visible = true;
    } else p.leaveVehicle(x, z, car.y);
    this.audio.door(car);
    this.jobs.onExitCar(car);
    this.save();
  }

  _enterHeli(h) {
    if (h.physical) {
      const p = h.physical.body.GetPosition();
      if (Math.hypot(p.GetX() - h.x, p.GetY() - h.y, p.GetZ() - h.z) > 0.1) {
        h.physical.dispose();
        h.physical = null;
      }
    }
    h.occupied = true;
    this.heli = h;
    this.mode = 'heli';
    this.focus = h;
    this.player.setWalking(false);
    this.player.mesh.visible = false;
    this.lookIdle = 9;
    this.audio.door(h);
    this.hud.toast(
      IS_TOUCH
        ? 'Vrtulník: páčka = let, ▲ nahoru, ▼ dolů.'
        : 'Vrtulník: mezerník = nahoru, Shift = dolů, W/S = vpřed/vzad, A/D = otáčení.',
      '',
      6000,
    );
  }

  _exitHeli() {
    const h = this.heli,
      p = this.player;
    if (!h.landed || h.speed > 2) {
      this.hud.toast('Vystoupit jde až po přistání.');
      return;
    }
    h.occupied = false;
    const lx = Math.cos(h.yaw),
      lz = -Math.sin(h.yaw);
    this.heli = null;
    this.mode = 'foot';
    this.focus = p;
    p.leaveVehicle(h.x + lx * 2.2, h.z + lz * 2.2, h.y);
    this.audio.door(h);
  }

  startCabinRide(trip = PILOT_TRIP) {
    if (this.cabin && this.ride.event.trip.id === trip) return;
    if (this.jobs.job || this.shifts.active || this.activities.active || this.mode === 'bike') {
      return 'Pro nástup nejdřív ukonči rozjetou aktivitu nebo vrať kolo.';
    }
    const table = this.transit.timetable,
      date = '2026-11-09',
      day = parseDay(date);
    const service = CABIN_SERVICES.find((item) => item.trip === trip);
    const event =
      service &&
      table
        .events(day)
        .find(
          (e) =>
            e.day === day &&
            e.trip.id === trip &&
            e.trip.route.type === service.type &&
            e.trip.route.ref === service.ref,
        );
    const index = event?.trip.stops.findIndex((s) => table.stops[s.stop][3] === service.stop);
    if (index == null || index < 0) return 'Průchozí spoj nemá v jízdním řádu zvolené nástupiště.';

    const [, x, z] = table.stops[event.trip.stops[index].stop];
    if (this.ride) this._alight(true);
    this._toFoot(x, z);
    this.setClock(date, event.trip.times[2 * index + 1] / HOUR_SECONDS);
    const vehicle = this.transit.placeAtStop(event, index);
    const door = this.transit.exitPoint(vehicle, {});
    this.player.place(door.x, door.z, vehicle.meshes[0].position.y);
    this._board(vehicle);
    this.cabin.x = 0;
    this.promptTimer = 0;
  }

  _board(v) {
    if (!this.shifts.active) {
      const p = this.player,
        door = v.cabinDoorAt(p.x, p.z, p.y);
      if (door === null) return;
      this.cabin = new TramCabin(door.door, { x: p.x, y: p.y, z: p.z }, v.sections, door.index);
      this.transit.setPassengerView(v, true);
      this.cabin.stop = v.stopIndex;
      this.camera.near = 0.06;
      this.camera.updateProjectionMatrix();
    }
    this.ride = v;
    this.mode = 'transit';
    this.focus = v;
    this.player.setWalking(false);
    this.player.mesh.visible = false;
    this.lookIdle = 9;
    this.jobs.onBoard(v);
    this.updateDepartures();
  }

  _leaveCabin() {
    if (!this.cabin) return;
    this.transit.setPassengerView(this.ride, false);
    this.cabin = null;
    this.camera.near = 0.4;
    this.camera.updateProjectionMatrix();
  }

  _cabinAction() {
    const c = this.cabin;
    if (c.seat) {
      c.seat = null;
      c.yaw = c.standingYaw;
    } else if (c.door !== null) {
      this._alight();
    } else {
      c.seat = c.nearbySeat();
      if (c.seat) {
        c.standingYaw = c.yaw;
        c.yaw = (Math.sign(c.seat.x) * Math.PI) / 5;
      }
    }
    this.promptTimer = 0;
  }

  _alight(force = false) {
    const v = this.ride,
      p = this.player;
    if (!force && (!v.canAlight || (this.cabin && (v.doorFraction < 0.85 || this.cabin.door === null)))) {
      this.hud.toast('Vystoupit jde v zastávce po otevření dveří.');
      return;
    }
    const o =
      this.cabin && force
        ? this.cabin.platform
        : this.transit.exitPoint(v, {}, this.cabin?.door ?? undefined, this.cabin?.section);
    if (this.cabin && !force && !this._platformClear(o)) {
      this.hud.toast('U těchto dveří je překážka. Zkus jiné dveře.');
      return;
    }
    const c = this.cabin ? o : this._clearSpot(o.x, o.z, 0.4);
    this._leaveCabin();
    this.ride = null;
    this.mode = 'foot';
    this.focus = p;
    p.leaveVehicle(c.x, c.z, c.y ?? v.y);
    this.jobs.onAlight(v);
    this.updateDepartures();
  }

  _nearestHeli() {
    const p = this.player;
    for (const h of this.helis) {
      if (Math.hypot(h.x - p.x, h.z - p.z) < 5 && Math.abs(h.y - p.y) < 2.5) return h;
    }
    return null;
  }

  doAction() {
    if (this.activities.playingTargets) return;
    if (this.activities.playingBowling) return this.activities.bowling.action();
    if (this.activities.golf.ball) return this.activities.golf.action();
    if (this.falls.active.has(this.player) || this.player.stun > 0) return;
    if (this.shifts.active) return this.shifts.doors();
    if (this.mode === 'car') return this._exitCar();
    if (this.mode === 'bike') return this.bikes.action();
    if (this.mode === 'heli') return this._exitHeli();
    if (this.mode === 'transit') return this.cabin ? this._cabinAction() : this._alight();
    return this._footAction()?.run() ?? null;
  }

  _footAction() {
    const p = this.player;
    if (this.falls.active.has(p) || p.stun > 0 || this.shifts.active || this.activities.golf.ball) return null;
    const activity = this.activities.choice();
    if (activity) return { label: activity.label, run: () => this.activities.act(activity) };
    if (this.activities.playingGolf) return null;
    const pizza = this.jobs.pizzaChoice();
    if (pizza) return pizza;
    const bike = this.bikes.footChoice();
    if (bike) return bike;
    const h = this._nearestHeli();
    if (h) return { label: 'Nasednout do vrtulníku', run: () => this._enterHeli(h) };
    const v = this.transit.boardable(p.x, p.z, p.y);
    if (v) {
      return {
        label: `Nastoupit · průchozí vůz · ${TRANSIT_NAME[v.route.type]} ${v.route.ref} → ${v.destination}`,
        run: () => this._board(v),
      };
    }
    const car = this.vehicles.nearestEnterable(p.x, p.z, p.y);
    return car
      ? {
          label: `${car.mode === 'parked' || car.mode === 'loose' ? 'Nastoupit' : 'Sebrat auto'} · ${car.type.name}`,
          run: () => this._enterCar(car),
        }
      : null;
  }

  /** Klávesa R: vrátí hráče (i s autem) na nejbližší silnici. */
  unstuck() {
    if (this.activities.playingGolf || this.activities.playingBowling) return this.activities.end('cancelled');
    if (this.mode === 'bike') return this.bikes.recover();
    if (this.falls.active.has(this.player) || this.player.stun > 0) return;
    const f = this.focus,
      w = this.world;
    if (this.mode === 'transit' || this.mode === 'heli') return;
    let r = w.nearestRoad(f.x, f.z, 400, RC.LIVING, 0, _road, f.y);
    if (!r) return;
    if (this.mode === 'car') {
      const first = r;
      const occupied = (obstacle, road) =>
        obstacle !== f &&
        Math.abs(obstacle.y - f.y) < 3 &&
        Math.hypot(obstacle.x - road.x, obstacle.z - road.z) < f.halfLen + obstacle.halfLen + 1;
      const free = (road) =>
        !this.vehicles.cars.some((other) => occupied(other, road)) &&
        !this.transit.obstacles.some((other) => occupied(other, road));
      if (!free(first)) {
        r = null;
        for (const shift of [8, -8, 16, -16, 24, -24, 32, -32]) {
          const candidate = w.nearestRoad(
            first.x + first.dx * shift,
            first.z + first.dz * shift,
            6,
            RC.LIVING,
            0,
            {},
            f.y,
          );
          if (candidate && free(candidate)) {
            r = candidate;
            break;
          }
        }
        if (!r) {
          this.hud.toast('Silnice je obsazená. Zkus to za chvíli.');
          return;
        }
      }
    }
    const tube = w.tunnelAt(r.x, r.z, f.y);
    const y = tube?.floor ?? w.roadSurfaceY(r.road, r.seg, r.t, r.x, r.z);
    if (this.mode === 'car') {
      this.car.place(r.x, r.z, Math.atan2(r.dx, r.dz), y);
      if (this.car !== this.garage.active) this.car.health = Math.max(this.car.health, 40);
    } else {
      this.player.place(r.x, r.z, y);
      this.activities.end('cancelled');
    }
    this.hud.toast('Zpět na silnici.');
  }

  // -------------------------------------------------- události ze světa ----
  onCrash(car, impact, other) {
    const mine = !!this.car && (car === this.car || other === this.car);
    const f = this.focus;
    if ((car.x - f.x) ** 2 + (car.z - f.z) ** 2 < 70 * 70 && this.crashCool <= 0) {
      this.particles.emit('sparks', car.x, car.y + 0.35, car.z, 6);
      this.audio.crash(impact * (mine ? 1 : 0.5), car);
      this.crashCool = 0.18;
    }
    if (!mine) return;
    this.jobs.onCrash(impact);
    this.shake = Math.min(1, this.shake + impact / 25);
    if (impact > 13) this._hurt((impact - 13) * 2.2);
    const o = car === this.car ? other : car;
    if (o && o.typeId === 'police') this.addWanted(1, 'Náraz do policejního vozu');
    else if (o && o.wasAI && impact > 6) {
      this.vehicles.crashPoints++;
      if (this.vehicles.crashPoints >= 3) {
        this.vehicles.crashPoints = 0;
        this.addWanted(1, 'Nebezpečná jízda');
      }
    }
    if (this.car && this.car.health <= 0 && !this.car.deadToast) {
      this.car.deadToast = true;
      this.hud.toast('Auto je na odpis. Najdi si jiné.', 'bad');
    }
  }

  queuePedHit(ped, car, velocity) {
    const vx = velocity.GetX(),
      vz = velocity.GetZ(),
      speed = Math.hypot(vx, vz);
    if (ped.state === 'down' || ped.stun > 0 || speed < 0.1) return;
    if ((this.pedHits.get(ped)?.speed ?? 0) < speed) this.pedHits.set(ped, { car, vx, vz, speed });
  }

  applyPedHit(ped, { car, vx, vz, speed }) {
    if (ped === this.player) {
      if ((this.mode !== 'foot' && this.mode !== 'bike') || speed <= 4) return;
      if (this.mode === 'bike') this.bikes.leave(this.bikes.leavePoint() ?? this.bikes.lastDry);
      ped.stun = 2;
      ped.vx = vx * 0.5;
      ped.vz = vz * 0.5;
      this.audio.crash(speed, car);
      this.shake = 0.6;
      this.falls.start(ped, vx * 0.9, Math.min(3, speed * 0.16), vz * 0.9);
      this._hurt(speed * 2.4);
      return;
    }
    if (speed <= 4) {
      const fx = Math.sin(car.yaw),
        fz = Math.cos(car.yaw);
      const side = (ped.x - car.x) * fz - (ped.z - car.z) * fx >= 0 ? 1 : -1;
      ped.x += fz * side * 0.08;
      ped.z -= fx * side * 0.08;
      return;
    }
    this.world.traffic.leaveCrossing(ped);
    ped.crossing = null;
    ped.state = 'down';
    ped.timer = 7;
    ped.vx = vx * 0.9;
    ped.vz = vz * 0.9;
    this.falls.start(ped, ped.vx, Math.min(3, speed * 0.16), ped.vz);
    this.onPedHit(ped, car, speed);
  }

  onPedHit(ped, car, speed) {
    this.audio.crash(5, ped);
    if (car === this.car) {
      this.jobs.onCrash(speed);
      this.addWanted(1, 'Srazil jsi chodce', { serious: true });
    }
  }

  _hurt(n) {
    const p = this.player;
    p.health = Math.max(0, p.health - n);
    if (p.health <= 0) this._hospital();
  }

  _serviceNear(kind) {
    const f = this.focus;
    let best = null,
      bd = 1e18;
    for (const s of this.world.meta.services) {
      if (s[2] !== kind) continue;
      const d = (s[0] - f.x) ** 2 + (s[1] - f.z) ** 2;
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  _toFoot(x, z) {
    this.bikes.interrupt();
    this.activities.end('interrupted', false);
    this.falls.finish(this.player);
    this.player.stun = 0;
    if (this.car) {
      this.car.mode = 'loose';
      this.car.noDriver = true;
      this.car.wasAI = false;
      this.car = null;
    }
    if (this.heli) {
      this.heli.occupied = false;
      this.heli = null;
    }
    this._leaveCabin();
    this.ride = null;
    this.mode = 'foot';
    this.focus = this.player;
    const c = this._clearSpot(x, z, 0.5);
    this.player.place(c.x, c.z);
    this.player.mesh.visible = true;
  }

  _hospital() {
    const s = this._serviceNear('hospital');
    const fee = Math.min(this.money, 300);
    this.addMoney(-fee);
    this.shifts.end('interrupted', 'Ošetření v nemocnici', false);
    this._toFoot(s ? s[0] : START.x, s ? s[1] : START.z);
    this.jobs.interrupt('Ošetření v nemocnici', false);
    this.player.health = 100;
    this._endPursuit();
    this.hud.toast(`Probral ses v nemocnici${s && s[3] ? ` (${s[3]})` : ''}. Ošetření: ${fee} Kč.`, 'bad', 5000);
    this.save();
  }

  _busted() {
    const offence = this.pursuitOffence;
    const destination = arrestDestination(this.focus, offence?.serious);
    const fine = Math.min(this.money, Math.max(200, Math.round((this.money * 0.1) / 10) * 10));
    this.addMoney(-fine);
    this.shifts.end('interrupted', `Zatčení a pokuta ${fine} Kč`, false);
    this._toFoot(destination.x, destination.z);
    this.player.yaw = this.camYaw = destination.yaw;
    this.camPitch = 0.12;
    this.jobs.interrupt(`Zatčení a pokuta ${fine} Kč`, false);
    this._endPursuit();
    this.stats.busted = (this.stats.busted || 0) + 1;
    const reason = offence ? ` Důvod: ${offence.reason}.` : '';
    this.hud.toast(`Zatčen! Pokuta ${fine} Kč. ${destination.name}.${reason}`, 'bad', 6500);
    this.audio.fail();
    this.save();
  }

  _endPursuit() {
    this.wanted = 0;
    this.bust = 0;
    this.cool = 0;
    this.wantedCool = 0;
    this.pursuitOffence = null;
    this.vehicles.crashPoints = 0;
  }

  _updateWanted(dt) {
    const f = this.focus;
    let near = 1e9;
    for (const c of this.vehicles.cars)
      if (c.mode === 'police') near = Math.min(near, Math.hypot(c.x - f.x, c.z - f.z));
    if (this.wanted > 0) {
      if (near > 125) this.cool += dt;
      else this.cool = 0;
      if (this.cool > 11 + 3 * this.wanted) {
        this.wanted--;
        this.cool = 0;
        if (this.wanted === 0) {
          this._endPursuit();
          this.hud.toast('Policie tě ztratila.');
        }
      }
      const speed = Math.hypot(f.vx || 0, f.vz || 0);
      if (near < 9 && speed < 2.2 && (this.mode === 'foot' || this.mode === 'car')) this.bust += dt;
      else this.bust = Math.max(0, this.bust - dt * 2);
      if (this.bust > 2.2) this._busted();
    } else this.bust = 0;
  }

  // ------------------------------------------------------------- kamera ----
  _platformClear(point) {
    const w = this.world;
    return (
      w.inBounds(point.x, point.z, 0) &&
      w.buildingAt(point.x, point.z) < 0 &&
      !w.blocked(point.x, point.z, 0.65) &&
      !w.isWater(point.x, point.z) &&
      !this.vehicles.cars.some((car) => car.blocksPassenger(point, this.player.radius))
    );
  }

  _cabinCamera() {
    const c = this.cabin,
      mesh = this.ride.meshes[c.section],
      cam = this.camera;
    c.yaw = wrapAngle(c.yaw - input.lookDX * 0.0052);
    c.pitch = clamp(c.pitch + input.lookDY * 0.004, -1.25, 1.25);
    const pos = c.seat ?? c;
    const eye = (c.seat ? 1.93 : 2.44) - (this.ride.isTatra ? 0 : 0.34);
    cam.position.set(pos.x, eye, pos.z).applyQuaternion(mesh.quaternion).add(mesh.position);
    cam.quaternion.copy(mesh.quaternion);
    // V měchu se pohled plynule přikloní k ose sousedního článku z obou stran spoje.
    const section = c.layout[c.section];
    const neighbour = pos.z > 0 ? c.section - 1 : c.section + 1;
    const distance = section.length / 2 - Math.abs(pos.z);
    if (!this.ride.isTatra && c.layout[neighbour] && distance < 0.75) {
      const other = this.ride.meshes[neighbour];
      const z = pos.z - (Math.sign(pos.z) * (section.length + c.layout[neighbour].length)) / 2;
      _v.set(pos.x, eye, z).applyQuaternion(other.quaternion).add(other.position);
      const mix = (0.75 - distance) / 1.5;
      cam.position.lerp(_v, mix);
      cam.quaternion.slerp(other.quaternion, mix);
    }
    cam.rotateY(Math.PI + c.yaw);
    cam.rotateX(-c.pitch);
    const direction = cam.getWorldDirection(_v);
    this.camYaw = Math.atan2(direction.x, direction.z);
    Object.assign(this.camInfo, { x: cam.position.x, z: cam.position.z, fx: direction.x, fz: direction.z });
  }

  _updateCamera(dt) {
    if (this.cabin) return this._cabinCamera();
    if (this.activities.golf.ball) return this.activities.golf.camera(dt, this.camera, this.camInfo);
    const w = this.world;
    // Mezi kroky fyziky kamera sleduje stejnou polohu a natočení jako vykreslená karoserie.
    const carMesh = this.mode === 'car' && this.driver ? this.car.mesh : null;
    const f = carMesh?.position ?? this.focus;
    this.camYaw -= input.lookDX * 0.0052;
    this.camPitch = clamp(this.camPitch + input.lookDY * 0.004, this.mode === 'foot' ? -Math.PI / 2 : 0.04, 1.35);
    if (input.zoom) this.zoom = clamp(this.zoom * (input.zoom > 0 ? 1.12 : 0.89), 0.55, 3.2);
    if (input.lookDX || input.lookDY) this.lookIdle = 0;
    else this.lookIdle += dt;

    let height = 1.5,
      base = 5.2,
      follow = null;
    if (this.mode === 'car') {
      height = 1.25;
      base = 7.2 + Math.min(4.5, Math.abs(this.car.speed) * 0.075);
      if (Math.abs(this.car.speed) > 1.5) {
        follow = carMesh?.rotation.y ?? this.car.yaw;
        if (this.car.speed < -1.5 && this.car.reverseTime > 0.8) follow += Math.PI;
      }
    } else if (this.mode === 'bike') {
      height = 1.15;
      base = 4.6;
      follow = f.yaw;
    } else if (this.mode === 'heli') {
      height = 2;
      base = 15;
      if (this.heli.speed > 3 || !this.heli.landed) follow = this.heli.yaw;
    } else if (this.mode === 'transit') {
      height = 2.6;
      base = this.ride.isTram ? 20 : 15;
      follow = this.ride.yaw;
    } else if (!input.freeLooking && Math.hypot(this.player.vx, this.player.vz) > 1.2 && this.lookIdle > 1.6)
      follow = this.player.yaw;
    if (this.camMode === 1) base *= 1.9;
    if (follow !== null && this.lookIdle > (this.mode === 'foot' ? 1.6 : 0.9)) {
      const rate = this.mode === 'foot' ? 0.9 : 2.6;
      this.camYaw += wrapAngle(follow - this.camYaw) * Math.min(1, dt * rate);
    }
    this.camYaw = wrapAngle(this.camYaw);

    const fx = Math.sin(this.camYaw),
      fz = Math.cos(this.camYaw);
    // U vodorovného pohledu se zastaví oběh kolem postavy. Výš se otáčí už jen pohled.
    const orbitPitch = Math.max(0.04, this.camPitch);
    const cp = Math.cos(orbitPitch),
      sp = Math.sin(orbitPitch);
    const ty = (f.y || 0) + height;
    let dist = base * this.zoom;
    const cx = f.x - fx * dist * cp,
      cz = f.z - fz * dist * cp,
      cy = ty + dist * sp;
    const t = w.raycast(f.x, f.z, cx, cz, (ty + cy) / 2 - 0.3);
    if (t < 1) dist = Math.max(1.3, dist * t - 0.5);
    this.camDist += (dist - this.camDist) * Math.min(1, dt * (dist < this.camDist ? 18 : 3.5));
    dist = this.camDist;
    const cam = this.camera;
    let camX = f.x - fx * dist * cp,
      camZ = f.z - fz * dist * cp;
    let camY = ty + dist * sp;
    const tunnel = w.tunnelAt(f.x, f.z, f.y);
    const clearance = tunnel?.tunnel.clearance ?? TUNNEL_HEIGHT;
    if (this.tunnelLight) {
      this.tunnelLight.visible = Boolean(tunnel?.inside);
      if (tunnel?.inside) this.tunnelLight.position.set(f.x, tunnel.floor + clearance - 0.45, f.z);
    }
    if (tunnel) {
      const tube = tunnel.tunnel,
        sampled = {};
      let floor = tunnel.floor;
      camX = f.x;
      camZ = f.z;
      camY = ty + 0.5;
      for (let d = 0.5; d <= dist; d += 0.5) {
        const x = f.x - fx * d * cp,
          z = f.z - fz * d * cp;
        if (!tube.position(x, z, tube.halfWidth - 0.3, sampled)) break;
        camX = x;
        camZ = z;
        floor = sampled.floor;
        camY = ty + d * sp;
      }
      camY = clamp(camY, floor + 0.7, floor + clearance - 0.35);
    } else {
      // Kamera zůstane nad terénem. U portálu respektuj výšku otevřeného zářezu.
      const ground = (x, z) => w.tunnelAt(x, z, Infinity)?.floor ?? w.heightAt(x, z);
      camY = Math.max(camY, ground(camX, camZ) + 0.7);
      for (let q = 1; q <= 3; q++) {
        const u = q / 4;
        const over = ground(f.x + (camX - f.x) * u, f.z + (camZ - f.z) * u) + 0.4 - (ty + (camY - ty) * u);
        if (over > 0) camY += over / u;
      }
    }
    const rail = cameraRailFraction(w, f.x, ty - 0.18, f.z, camX, camY - 0.18, camZ);
    if (rail < 1) {
      const length = Math.hypot(camX - f.x, camY - ty, camZ - f.z);
      const fraction = Math.max(0, rail - 0.18 / length);
      camX = f.x + (camX - f.x) * fraction;
      camY = ty + (camY - ty) * fraction;
      camZ = f.z + (camZ - f.z) * fraction;
      this.camDist = Math.min(this.camDist, length * fraction);
    }
    cam.position.set(camX, camY, camZ);
    if (this.shake > 0.01) {
      cam.position.x += (effectsRandom() - 0.5) * this.shake * 0.5;
      cam.position.y += (effectsRandom() - 0.5) * this.shake * 0.5;
      this.shake *= Math.exp(-6 * dt);
    }
    _v.set(f.x + fx * 1.5, ty + 0.2, f.z + fz * 1.5);
    cam.lookAt(_v);
    if (this.camPitch < orbitPitch) {
      const direction = _v.sub(cam.position);
      const elevation = Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
      const fraction = (orbitPitch - this.camPitch) / (orbitPitch + Math.PI / 2);
      cam.rotateX(fraction * (Math.PI / 2 - elevation));
    }
    const speed = Math.hypot(this.focus.vx || 0, this.focus.vz || 0);
    const fov = 60 + Math.min(14, speed * 0.3);
    if (Math.abs(cam.fov - fov) > 0.1) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
    this.camInfo = this.camInfo || {};
    // Provoz a chodci při výběru místa vycházejí z kamery bez vizuálního otřesu.
    this.camInfo.x = camX;
    this.camInfo.z = camZ;
    this.camInfo.fx = fx;
    this.camInfo.fz = fz;
  }

  // -------------------------------------------------------------- krok ----
  update(dt, elapsed = dt) {
    this.logicMs = this.physicsMs = null;
    if (this.paused) return;
    try {
      const logicStart = DEBUG ? performance.now() : 0;
      pollInput(this.shifts.active ? 'shift' : this.cabin ? 'foot' : this.mode);
      if (this.activities.playingTargets) {
        this.activities.targets.update(dt);
        return;
      }
      if (this.activities.playingBowling) {
        if (!this.mapOpen) {
          if (input.pressed.has('action')) this.doAction();
          if (input.pressed.has('reset')) this.activities.end('cancelled');
          if (this.activities.playingBowling) {
            const bowling = this.activities.bowling;
            const physicsStart = DEBUG ? performance.now() : 0;
            (bowling.pool.table ?? bowling.lane).world.update(elapsed);
            if (DEBUG) this.physicsMs = performance.now() - physicsStart;
            bowling.update(dt, input);
            if (DEBUG) this.logicMs = performance.now() - logicStart - this.physicsMs;
          }
        }
        return;
      }
      if (input.pressed.has('map')) this.toggleMap();
      if (this.mapOpen) return;

      this.time += dt;
      this.postfx?.exposure?.update(dt);
      this.crashCool -= dt;
      this.wantedCool -= dt;
      const p = this.player;
      if (input.pressed.has('action')) this.doAction();
      if (this.activities.playingBowling || this.activities.playingTargets) return;
      if (input.pressed.has('job')) this.jobs.toggle();
      if (input.pressed.has('camera')) this.camMode = (this.camMode + 1) % 2;
      if (input.pressed.has('reset')) this.unstuck();
      if (input.pressed.has('beams') && this.mode === 'car') this.car.highBeam = !this.car.highBeam;
      if (input.pressed.has('horn') && this.mode === 'car') this.audio.horn(this.car);
      if (input.pressed.has('horn') && this.shifts.active) {
        if (this.ride.isTram) this.audio.bell(this.ride);
        else this.audio.horn(this.ride);
      }
      const previousDay = this.clock.day,
        previousTime = this.clock.now;
      if (this.clock.followsPrague) this.clock.setPrague();
      else this.clock.tick(elapsed);
      const clockAdvance = this.clock.now - previousTime;
      // Při prvním pohledu z vozu může příprava obrazu trvat několik sekund.
      // Hodiny za tu dobu běží dál, cestující ale pořád patří ke stejnému spoji.
      const expectedAdvance = this.cabin ? elapsed : dt;
      const jump = input.pressed.has('time');
      if (jump && this.shifts.active) this.hud.toast('Během směny platí její herní rozpis.');
      if (jump && !this.shifts.active) {
        this.clock.setTime(this.clock.now + 3 * HOUR_SECONDS);
        this.syncClock(true);
      } else if (!this.shifts.active && (clockAdvance < 0 || clockAdvance > expectedAdvance + 2)) {
        this.syncClock(true);
      } else {
        this.envTimer -= dt;
        if (this.envTimer <= 0 || this.clock.day !== previousDay) this.syncClock();
        else this.hud.clock(this.clock, this.clockVisible);
      }
      this.world.traffic.tick(dt, this.mode === 'foot' ? this.player : null);
      env.time.value = this.time;

      if (this.driver && (this.mode !== 'car' || this.car !== this.driver.car)) {
        if (this.vehicles.cars.includes(this.driver.car)) this.trafficBodies.keepCar(this.driver);
        else this.driver.dispose();
        this.driver = null;
      }
      this.colliders.update(this.focus.x, this.focus.z);
      this.player.setWalking(
        (this.mode === 'bike' || (this.mode === 'foot' && !this.activities.golf.ball)) &&
          !this.falls.active.has(this.player),
      );
      if (this.activities.golf.ball) this.activities.golf.input(dt, input.moveX, input.moveY);
      if (this.mode === 'car' && !this.driver)
        this.driver = this.trafficBodies.takeCar(this.car) ?? new PlayerVehicle(this.physics, this.car);
      if (this.car?.physicsTeleport && this.driver) {
        this.driver.teleport();
        this.car.physicsTeleport = false;
      }
      for (const h of this.helis) {
        const near = h === this.heli || Math.hypot(h.x - this.focus.x, h.z - this.focus.z) <= 150;
        if (near && this.colliders.tiles.has(this.world.chunkIndex(h.x, h.z))) {
          if (!h.physical) h.physical = new HelicopterBody(this.physics, h);
        } else if (h.physical) {
          h.physical.dispose();
          h.physical = null;
        }
      }
      this.trafficBodies.update(this, dt);
      this.fallDamage = 0;
      const physicsStart = DEBUG ? performance.now() : 0;
      this.physics.update(elapsed);
      const physicsEnd = DEBUG ? performance.now() : 0;
      for (const [ped, hit] of this.pedHits) this.applyPedHit(ped, hit);
      this.pedHits.clear();
      if (this.driver?.impactSpeed > 0) {
        const other = this.trafficBodies.carForBody(this.driver.impactBody);
        const impact = this.driver.applyImpact();
        this.onCrash(this.driver.car, impact, other);
      }

      if (this.car?.floodTime >= 4) this._exitCar();
      for (const car of this.water.sunk) {
        if (p.lastCar === car) {
          p.lastCar = null;
          this.hud.toast('Auto se potopilo.', 'bad');
        }
        if (car === this.garage.active) car.health = 0;
        this.vehicles.remove(car);
        this.save();
      }
      this.water.sunk.clear();

      // pohyb podle režimu
      if (this.mode === 'foot') {
        if (this.fallDamage > 0) {
          this.falls.start(p, p.vx, -3, p.vz);
          this.audio.crash(8, p);
          this._hurt(this.fallDamage);
        }
        if (p.health < 100) p.health = Math.min(100, p.health + dt * 0.8);
      } else if (this.mode === 'car') {
        const car = this.car;
        car.reverseTime = car.speed < -1 ? (car.reverseTime || 0) + dt : 0;
      }

      // svět
      const onFoot = this.mode === 'foot';
      const obs = this.vehicles.obstacles;
      obs.length = 0;
      for (const o of this.transit.obstacles) obs.push(o);
      if (onFoot || this.mode === 'bike') obs.push(p);
      // stojící vrtulníky jsou pro auta pevná překážka
      const heavy = this.transit.heavy.slice();
      for (const h of this.helis) {
        if (!h.landed) continue;
        obs.push(h);
        const hx = Math.sin(h.yaw),
          hz = Math.cos(h.yaw);
        heavy.push(
          { x: h.x + hx * 0.6, z: h.z + hz * 0.6, y: h.y, r: 1.5, vx: h.vx, vz: h.vz },
          { x: h.x - hx * 2.6, z: h.z - hz * 2.6, y: h.y, r: 0.8, vx: h.vx, vz: h.vz },
        );
      }
      this.vehicles.update(dt, this.focus, this.camInfo, heavy);
      this.driver?.render(this.physics.clock.alpha);
      this.peds.update(dt, this.focus, this.camInfo, this.vehicles.cars);
      this.jobs.update(dt);
      this.shifts.show();
      this.activities.update(dt);
      this.bikes.update();
      this._updateWanted(dt);
      if (DEBUG) {
        this.logicMs = physicsStart - logicStart + (performance.now() - physicsEnd);
        this.physicsMs = physicsEnd - physicsStart;
      }
      this._updateCamera(dt);
      this.chunks.heritage.updateTime(this.hour, dt);
      this.particles.update(dt, this.vehicles.cars, this.focus, QUALITY.waterDetail);
      this.audio.update(dt);
      this.env.update(this.camera);
      const fast = Math.hypot(this.focus.vx || 0, this.focus.vz || 0) > 18;
      this.chunks.update(this.focus.x, this.focus.z, QUALITY.view, fast ? 2 : 1, this.focus.y);
      this._updateHud(dt);

      this.saveTimer -= dt;
      if (this.saveTimer <= 0) {
        this.saveTimer = 20;
        this.save();
      }
    } finally {
      endFrame();
    }
  }

  _updateHud(dt) {
    const hud = this.hud,
      f = this.focus,
      w = this.world;
    hud.wanted(this.wanted);
    hud.health(this.player.health);
    if (this.mode === 'car')
      hud.speed(
        this.car.speed * 3.6,
        `${this.car === this.garage.active ? 'Vlastní · ' : ''}${this.car.type.name}${this.car.health < 40 ? ' · poškozené' : ''}`,
      );
    else if (this.mode === 'bike')
      hud.speed(this.bikes.speed * 3.6, this.bikes.rental?.courier ? 'Kurýrní kolo' : 'Sdílené elektrokolo');
    else if (this.mode === 'heli') hud.speed(this.heli.speed * 3.6, `Vrtulník · výška ${Math.round(this.heli.y)} m`);
    else if (this.mode === 'transit')
      hud.speed(
        this.ride.v * 3.6,
        `${TRANSIT_NAME[this.ride.route.type]} ${this.ride.route.ref} → ${this.ride.destination}`,
      );
    else hud.speed(null);

    this.placeTimer -= dt;
    if (this.placeTimer <= 0) {
      this.placeTimer = 0.4;
      const r = w.nearestRoad(f.x, f.z, 45, RC.PEDESTRIAN, 0, _road);
      const name = r ? w.roadNames[w.r.name[r.road]] : '';
      const alt = Math.round(w.baseElevation + (this.mode === 'heli' ? w.heightAt(f.x, f.z) : f.y || 0));
      const dist = w.districtAt(f.x, f.z);
      hud.place(name || '', `${dist ? `${dist} · ` : ''}${alt} m n. m.`);
      let limit = 0;
      if (this.mode === 'car') {
        const road = w.nearestRoad(f.x, f.z, 16, DRIVABLE_MAX, 0, _road, f.y);
        if (road && road.dist <= w.r.w[road.road] / 2 + 0.7) {
          const forward = road.dx * Math.sin(f.yaw) + road.dz * Math.cos(f.yaw) >= 0;
          limit = (forward ? w.r.limitForward : w.r.limitBackward)?.[road.road] ?? 0;
        }
      }
      hud.speedLimit(this.shifts.active ? f.shiftLimit : limit);
    }
    this.promptTimer -= dt;
    if (this.promptTimer <= 0) {
      this.promptTimer = 0.15;
      const key = 'F';
      let html = '',
        actionLabel;
      if (this.mode === 'foot') {
        actionLabel = this._footAction()?.label;
        if (actionLabel) html = `<kbd>${key}</kbd>${escapeHtml(actionLabel)}`;
        else if (this.player.swimming) html = 'Plaveš…';
      } else if (this.mode === 'bike') {
        actionLabel = this.bikes.rideLabel();
        html = `<kbd>${key}</kbd>${escapeHtml(actionLabel)}`;
      } else if (this.shifts.active) {
        html = IS_TOUCH ? '▲ Plyn · ▼ Brzda · F Dveře' : 'W Plyn · S Brzda · F Dveře';
      } else if (this.cabin) {
        actionLabel = this.cabin.action;
        const closed = actionLabel === 'Vystoupit' && (!this.ride.canAlight || this.ride.doorFraction < 0.85);
        html = closed
          ? 'Dveře jsou zavřené'
          : actionLabel
            ? `<kbd>${key}</kbd>${escapeHtml(actionLabel)}`
            : 'Přejdi k sedadlu nebo ke dveřím';
        const stop = this.ride.stops[this.ride.stopIndex];
        if (stop) html += ` · ${escapeHtml(stop[1])}`;
        if (this.ride.event.trip.exit && this.ride.stopIndex === this.ride.stops.length - 1)
          html += ' · poslední zastávka na mapě';
      } else if (this.mode === 'transit') {
        const ride = this.ride,
          st = ride.stops[ride.stopIndex];
        const boundary = ride.event.trip.exit && ride.stopIndex === ride.stops.length - 1;
        if (ride.canAlight) html = `<kbd>${key}</kbd>Vystoupit · ${escapeHtml(st[1])}`;
        else if (st) html = `Příští zastávka · ${escapeHtml(st[1])}`;
        if (boundary) html += ' · poslední zastávka na mapě';
      } else if (this.mode === 'heli' && this.heli.landed && this.heli.speed < 2) html = `<kbd>${key}</kbd>Vystoupit`;
      hud.prompt(html, actionLabel);
    }
    // minimapa
    const markers = [...this.jobs.markers(), ...this.shifts.markers()];
    if (this.mode === 'foot' || this.mode === 'transit') {
      for (const [, x, z] of this.transit.timetable.nearby(f.x, f.z, 240)) {
        markers.push({ x, z, color: '#8ee1d9', size: 2.8, local: true });
      }
    }
    for (const station of this.bikes.stations) {
      if ((station.x - f.x) ** 2 + (station.z - f.z) ** 2 < 330 ** 2) {
        markers.push({ x: station.x, z: station.z, color: BIKE_COLOR, size: 3.5, local: true });
      }
    }
    for (const c of this.vehicles.cars)
      if (c.mode === 'police')
        markers.push({
          x: c.x,
          z: c.z,
          color: Math.floor(this.time * 4) % 2 ? '#3d8bfd' : '#e2483d',
          size: 4.5,
          local: true,
        });
    for (const h of this.helis)
      if (h !== this.heli) markers.push({ x: h.x, z: h.z, color: '#7fd0ff', size: 4, local: true });
    for (const lm of this.jobs.landmarks)
      if (!lm.found) markers.push({ x: lm.x, z: lm.z, color: '#aab3ba', size: 3.5, local: true });
    // naposledy použité auto, ať se dá znovu najít
    const lc = this.player.lastCar;
    if (this.mode === 'foot' && lc && this.vehicles.cars.includes(lc) && Math.hypot(lc.x - f.x, lc.z - f.z) < 500) {
      markers.push({ x: lc.x, z: lc.z, color: '#ffffff', size: 4.5 });
    }
    hud.minimap(
      f.x,
      f.z,
      this.camYaw,
      f.yaw || 0,
      markers,
      this.shifts.active?.path ?? this.jobs.displayedRoad,
      this.jobs.displayedWalk,
      this.jobs.displayedBike,
    );
  }

  toggleMap(force) {
    const el = document.getElementById('bigmap');
    this.mapOpen = force !== undefined ? force : !this.mapOpen;
    this.audio.setMapPaused(this.mapOpen);
    el.classList.toggle('hidden', !this.mapOpen);
    if (this.mapOpen) this.areaMap.open();
    else {
      this.areaMap.close();
      if (el.contains(document.activeElement)) document.activeElement.blur();
    }
  }

  render() {
    if (this.activities.playingTargets) return;
    this.renderer.info.reset();
    if (this.activities.playingBowling) return this.activities.bowling.render(this.renderer, this.camera.aspect);
    const cam = this.camera.position;
    this.precipitation.update(
      this.weather,
      QUALITY.particles,
      !this.particles.enabled ||
        ((this.weather.rain || this.weather.flakes) && this.world.tunnelAt(cam.x, cam.z, cam.y)?.inside),
    );
    if (this.postfx) this.postfx.motion.value = this.motionEnabled;
    this.env.clouds?.render(this.camera);
    this.env.updateSkyLight();
    this.nightLights?.update(
      this.camera,
      this.chunks.chunks,
      this.vehicles.cars,
      this.env.night,
      this.mode === 'car' ? this.car : null,
    );
    if (this.postfx) this.postfx.render();
    else this.renderer.render(this.scene, this.camera);
  }

  adapt(elapsed, measure) {
    if (
      PARAMS.get('adapt') === '0' ||
      this.graphicsBusy ||
      this.mapOpen ||
      this.activities.playingBowling ||
      this.activities.playingTargets
    )
      return;
    this.graphicsTime += elapsed;
    this.resolutionTime += elapsed;
    const choosing =
      this.graphicsTime >= 10 && !this.graphicsOverride && this.graphics.choice === 'auto' && !this.graphics.automatic;
    if (this.resolutionTime < 2 && !choosing) return;
    this.resolutionTime = 0;
    const { workMs, gpuMs } = measure(choosing ? 10000 : 2000);
    if (!workMs) return;
    const cpu = workMs.p95,
      gpu = gpuMs?.p95 ?? null;
    if (choosing) {
      const profile = automaticQuality(IS_MOBILE, cpu, gpu);
      this.graphics.automatic = profile;
      void this.changeGraphics(profile).then((applied) => {
        if (!applied) this.graphics.automatic = QUALITY.name;
        this.save();
        this.onGraphicsChanged?.();
      });
      return;
    }
    this.setResolutionScale(resolutionScale(this.resolutionScale, cpu, gpu));
  }

  setResolutionScale(scale) {
    const ratio = Math.min(devicePixelRatio || 1, profilePixelRatio(QUALITY.pixelRatio, IS_MOBILE)) * scale;
    this.resolutionScale = scale;
    if (ratio === this.pixelRatio) return;
    this.pixelRatio = ratio;
    this.renderer.setPixelRatio(ratio);
  }

  async setGraphicsChoice(choice) {
    if (this.graphicsBusy || (choice !== 'auto' && !Object.hasOwn(PROFILES, choice))) return false;
    if (!(await this.changeGraphics(choice === 'auto' ? DEFAULT_QUALITY : choice))) return false;
    this.graphicsOverride = null;
    this.graphics = { choice, automatic: null };
    this.graphicsTime = 0;
    this.save();
    this.onGraphicsChanged?.();
    return true;
  }

  async changeGraphics(profile) {
    if (profile === QUALITY.name) return true;
    const previous = QUALITY.name;
    this.graphicsBusy = true;
    try {
      await this.rebuildGraphics(profile);
      return true;
    } catch (error) {
      console.warn('Předvolbu grafiky se nepodařilo použít.', error);
      try {
        await this.rebuildGraphics(previous);
      } catch (restoreError) {
        console.error('Původní grafiku se nepodařilo obnovit.', restoreError);
      }
      return false;
    } finally {
      this.graphicsBusy = false;
    }
  }

  async rebuildGraphics(profile) {
    this.postfx?.dispose();
    this.postfx = null;
    this.env.dispose();
    this.nightLights?.dispose();
    applyQualityProfile(profile);
    this.nightLights = QUALITY.pointLights
      ? new NightLights(this.renderer, this.scene, QUALITY.pointLights, QUALITY.headLights)
      : null;
    this.falls.limit(QUALITY.ragdolls);
    this.renderer.shadowMap.enabled = QUALITY.shadows;
    this.camera.far = QUALITY.view * 1.35;
    this.camera.updateProjectionMatrix();
    this.setResolutionScale(1);
    this.chunks.applyQuality();
    for (const car of this.vehicles.cars) {
      setCarAppearanceQuality(car.mesh);
      if (QUALITY.carLights) addCarLight(car.mesh, car.type);
      else if (car.mesh.userData.light) car.mesh.userData.light.visible = false;
    }
    this.env = new Environment(this.scene, this.renderer);
    this.env.setFlare(this.flareEnabled);
    this.updateWeather();
    this.env.setHour(this.hour, this.clock.day);
    this.env.update(this.camera);
    this.postfx = createPostFX(this.renderer, this.scene, this.camera, this.world, this.env);
    await this.chunks.prepareStart(this.focus, QUALITY.view);
    await this.env.prepareSkyLight();
    if (this.postfx) await this.postfx.prepare();
    else await this.renderer.compileAsync(this.scene, this.camera);
    this.render();
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    if (this.env.csm?.camera) this.env.csm.updateFrustums();
    this.renderer.setSize(innerWidth, innerHeight);
  }
}
