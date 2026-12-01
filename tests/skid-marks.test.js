import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three/webgpu';
import { SkidMarks, skidMarksAllowed, tireTrackIntensity } from '../src/fx/skid-marks.js';

test('parametry stopy=0 a efekty=0 vypnou stopy pneumatik', () => {
  assert.equal(skidMarksAllowed(new URLSearchParams('')), true);
  assert.equal(skidMarksAllowed(new URLSearchParams('stopy=0')), false);
  assert.equal(skidMarksAllowed(new URLSearchParams('efekty=0')), false);
});

test('stopy rozlišují smyk, prudké brzdění, sněhové koleje a klidový stav', () => {
  assert.equal(tireTrackIntensity(15, 0.8, true, 0, true).kind, null, 've vzduchu stopa nevzniká');
  assert.equal(tireTrackIntensity(5, 0.05, false, 0, false).kind, null, 'běžná jízda po suchu stopu nedělá');
  const drift = tireTrackIntensity(12, 0.6, false, 0, false);
  assert.equal(drift.kind, 'skid');
  assert.ok(drift.alpha > 0.4, 'boční smyk zanechá výraznou gumovou stopu');
  assert.equal(drift.allWheels, false, 'při čistém bočním smyku kreslí zadní kola');
  const brake = tireTrackIntensity(14, 0, true, 0, false);
  assert.equal(brake.kind, 'skid');
  assert.equal(brake.allWheels, true, 'prudké brzdění kreslí všemi čtyřmi koly');
  const snow = tireTrackIntensity(3, 0, false, 0.5, false);
  assert.equal(snow.kind, 'snow');
  assert.equal(snow.allWheels, true, 've sněhu zůstávají koleje všech kol');
});

test('SkidMarks zůstávají prázdné skryté, při smyku zapisují pás a po clear se vyčistí', () => {
  const scene = new Scene();
  const marks = new SkidMarks(scene, 16);
  assert.equal(marks.mesh.visible, false);
  const car = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 12,
    skid: 0.7,
    brakeLights: false,
    air: false,
    type: { wid: 1.8, len: 4.2 },
  };
  marks.recordCar(car, 1.0, 0);
  car.z = 1.2;
  marks.recordCar(car, 1.1, 0);
  assert.equal(marks.count, 2, 'dvě zadní kola zapíší dva navazující pruhy');
  assert.equal(marks.mesh.visible, true);
  marks.clear();
  assert.equal(marks.count, 0);
  assert.equal(marks.mesh.visible, false);
  marks.dispose();
});
