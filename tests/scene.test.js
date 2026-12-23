import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import * as Astronomy from 'astronomy-engine';
import { horizon, OBSERVER } from '../src/astronomy.js';
import { lunarOrbitGeometry, orbitViewFrustum, skyVector, verticalFieldOfView } from '../src/scene.js';

describe('lunar orbital plane', () => {
  const timestamp = Date.parse('2024-04-17T20:00:00Z');
  const day = 86400000;

  it('uses the geocentric equatorial position and its instantaneous orbital plane', () => {
    const date = Astronomy.MakeTime(new Date(timestamp));
    const moon = Astronomy.RotateVector(Astronomy.Rotation_EQJ_EQD(date), Astronomy.GeoMoon(date));
    const expected = new THREE.Vector3(moon.x, moon.z, -moon.y).normalize();
    const geometry = lunarOrbitGeometry(timestamp);
    expect(geometry.direction.distanceTo(expected)).toBeLessThan(1e-10);
    expect(geometry.declination).toBeCloseTo(Math.asin(expected.y) * 180 / Math.PI, 8);
    expect(geometry.normal.length()).toBeCloseTo(1);
    expect(geometry.normal.dot(geometry.direction)).toBeCloseTo(0);
    expect(geometry.normal.y).toBeGreaterThan(0);
  });

  it('shows monthly lunar motion, sidereal Earth rotation and much slower nodal precession', () => {
    const start = lunarOrbitGeometry(timestamp);
    const halfMonth = lunarOrbitGeometry(timestamp + 13.66 * day);
    const month = lunarOrbitGeometry(timestamp + 27.32 * day);
    const siderealDay = lunarOrbitGeometry(timestamp + 0.99727 * day);
    const halfPrecession = lunarOrbitGeometry(timestamp + 9.3 * 365.25 * day);
    const fullPrecession = lunarOrbitGeometry(timestamp + 18.6 * 365.25 * day);
    expect(start.declination * halfMonth.declination).toBeLessThan(0);
    expect(Math.abs(start.declination - month.declination)).toBeLessThan(5);
    expect(start.normal.angleTo(month.normal)).toBeLessThan(0.02);
    expect(start.normal.angleTo(halfPrecession.normal)).toBeGreaterThan(0.1);
    expect(start.normal.angleTo(fullPrecession.normal)).toBeLessThan(0.02);
    expect(Math.abs(Math.atan2(Math.sin(siderealDay.earthRotation - start.earthRotation),
      Math.cos(siderealDay.earthRotation - start.earthRotation)))).toBeLessThan(0.001);
  });
});

describe('ground view geometry', () => {
  it('places compass directions and altitude in the observer frame', () => {
    const north = skyVector(0, 0, 1);
    const east = skyVector(90, 0, 1);
    const zenith = skyVector(0, 90, 1);
    expect(north.z).toBeCloseTo(-1);
    expect(east.x).toBeCloseTo(1);
    expect(zenith.y).toBeCloseTo(1);
    expect(skyVector(180, -30, 1).y).toBeCloseTo(-0.5);
  });

  describe('orbital sky-view frustum', () => {
    const timestamp = Date.parse('2024-04-17T20:00:00Z');
    const makeCamera = (azimuth, altitude, aspect = 16 / 9) => {
      const camera = new THREE.PerspectiveCamera(verticalFieldOfView(aspect), aspect, 0.1, 100);
      camera.lookAt(skyVector(azimuth, altitude));
      return camera;
    };

    it('aligns the center ray with the topocentric Moon in the ecliptic frame', () => {
      const position = horizon(timestamp);
      const { forward } = orbitViewFrustum(timestamp, makeCamera(position.azimuth, position.altitude));
      const date = Astronomy.MakeTime(new Date(timestamp));
      const moon = Astronomy.GeoMoon(date);
      const observer = Astronomy.ObserverVector(date, OBSERVER, false);
      const expected = Astronomy.Ecliptic(new Astronomy.Vector(moon.x - observer.x, moon.y - observer.y, moon.z - observer.z, date)).vec;
      expect(forward.angleTo(new THREE.Vector3(expected.x, expected.y, expected.z)) * 180 / Math.PI).toBeLessThan(0.01);
    });

    it('preserves the actual field opening and observer position while looking around', () => {
      const a = orbitViewFrustum(timestamp, makeCamera(90, 15));
      const b = orbitViewFrustum(timestamp, makeCamera(180, 15));
      expect(a.origin.distanceTo(b.origin)).toBeLessThan(1e-10);
      expect(a.origin.length()).toBeCloseTo(0.6);
      expect(a.forward.angleTo(b.forward)).toBeGreaterThan(1);
      const left = a.corners[0].clone().add(a.corners[3]).multiplyScalar(0.5).sub(a.origin);
      const right = a.corners[1].clone().add(a.corners[2]).multiplyScalar(0.5).sub(a.origin);
      expect(left.angleTo(right) * 180 / Math.PI).toBeCloseTo(120, 6);
    });

    it('updates for time, tilt, aspect changes and below-horizon views without invalid geometry', () => {
      const camera = makeCamera(0, -89);
      const a = orbitViewFrustum(timestamp, camera);
      const b = orbitViewFrustum(timestamp + 6 * 3600000, camera);
      expect(a.origin.distanceTo(b.origin)).toBeGreaterThan(0.1);
      expect(a.forward.distanceTo(b.forward)).toBeGreaterThan(0.1);
      const portrait = orbitViewFrustum(timestamp, makeCamera(0, 89, 0.5));
      for (const point of [portrait.origin, portrait.forward, ...portrait.corners]) {
        expect(point.toArray().every(Number.isFinite)).toBe(true);
      }
      expect(portrait.corners[0].distanceTo(portrait.corners[1])).not.toBeCloseTo(a.corners[0].distanceTo(a.corners[1]));
    });
  });

  it('uses a 120 degree horizontal field on a wide screen and caps portrait distortion', () => {
    const aspect = 16 / 9;
    const vertical = verticalFieldOfView(aspect) * Math.PI / 180;
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect) * 180 / Math.PI;
    expect(horizontal).toBeCloseTo(120);
    expect(verticalFieldOfView(0.3)).toBe(145);
    for (const zoom of [30, 160]) {
      const verticalZoom = verticalFieldOfView(2, zoom) * Math.PI / 180;
      expect(2 * Math.atan(Math.tan(verticalZoom / 2) * 2) * 180 / Math.PI).toBeCloseTo(zoom);
    }
    expect(verticalFieldOfView(aspect, 160)).toBe(145);
  });
});
