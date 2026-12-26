import { describe, expect, it } from 'vitest';
import { angularSeparation, apparentDiameter, calendarStep, dailyMoonMaximum, declinationSeries, events, findSkyMatch, formatLocal, fromBerlinParts, horizon, HOUR, localDayBounds, moonDeclination, observation, phaseName } from '../src/astronomy.js';
import { TimeAnimator } from '../src/animation.js';
import { lunarOrbitGeometry } from '../src/scene.js';
import { buildDeclinationPaths } from '../src/timeline.js';

describe('Frankfurt ephemerides', () => {
  it('calculates realistic, distance-dependent apparent diameters', () => {
    expect(apparentDiameter(1737.4, 384400)).toBeCloseTo(0.5179, 3);
    expect(apparentDiameter(695700, 149597870.7)).toBeCloseTo(0.5329, 3);
    const winter = observation(Date.parse('2027-01-03T12:00:00Z'));
    const summer = observation(Date.parse('2027-07-04T12:00:00Z'));
    expect(winter.sunDiameter).toBeGreaterThan(summer.sunDiameter);
    for (const data of [winter, summer]) {
      expect(data.moonDiameter).toBeGreaterThan(0.47);
      expect(data.moonDiameter).toBeLessThan(0.58);
      expect(data.sunDiameter).toBeGreaterThan(0.52);
      expect(data.sunDiameter).toBeLessThan(0.55);
    }
  });

  it('agrees with the JPL Horizons airless observer reference', () => {
    // Horizons 301, coord@399, 8.6821 E / 50.1109 N / 0.112 km, 2024-04-08 18:00 UTC.
    const position = horizon(Date.parse('2024-04-08T18:00:00Z'));
    expect(position.azimuth).toBeCloseTo(281.583150, 2);
    expect(position.altitude).toBeCloseTo(-0.472574, 2);
    const later = horizon(Date.parse('2024-04-08T19:00:00Z'));
    expect(later.azimuth).toBeCloseTo(293.078857, 2);
    expect(later.altitude).toBeCloseTo(-9.082890, 2);
  });

  it('reports the near-new Moon at the 2024 eclipse and geocentric distance', () => {
    const moon = observation(Date.parse('2024-04-08T18:00:00Z'));
    expect(moon.phaseName).toBe('New Moon');
    expect(moon.illumination).toBeLessThan(0.001);
    expect(moon.distance).toBeGreaterThan(350000);
    expect(moon.distance).toBeLessThan(370000);
    expect(phaseName(180)).toBe('Full Moon');
  });

  it('finds future events independently', () => {
    const now = Date.parse('2024-04-08T18:00:00Z');
    const result = events(now);
    for (const date of Object.values(result)) expect(date.getTime()).toBeGreaterThan(now);
  });
});

describe('Berlin time', () => {
  it('uses the entire local day across daylight-saving changes', () => {
    const spring = localDayBounds(Date.parse('2024-03-31T12:00:00Z'));
    expect(spring.start).toBe(Date.parse('2024-03-30T23:00:00Z'));
    expect(spring.end - spring.start).toBe(23 * HOUR);
    const autumn = localDayBounds(Date.parse('2024-10-27T12:00:00Z'));
    expect(autumn.start).toBe(Date.parse('2024-10-26T22:00:00Z'));
    expect(autumn.end - autumn.start).toBe(25 * HOUR);
  });

  it('formats the daylight-saving transition and distinguishes both folded times', () => {
    expect(formatLocal(new Date('2024-03-31T00:30:00Z'))).toContain('01:30 CET');
    expect(formatLocal(new Date('2024-03-31T01:30:00Z'))).toContain('03:30 CEST');
    expect(fromBerlinParts({ year: 2024, month: 3, day: 31, hour: 2, minute: 30, second: 0 })).toEqual([]);
    const fold = fromBerlinParts({ year: 2024, month: 10, day: 27, hour: 2, minute: 30, second: 0 });
    expect(fold).toEqual([Date.parse('2024-10-27T00:30:00Z'), Date.parse('2024-10-27T01:30:00Z')]);
  });

  describe('daily maximum altitude', () => {
    it('uses the day boundary when the next transit falls after midnight', () => {
      const maximum = dailyMoonMaximum(Date.parse('2026-12-23T12:00:00Z'));
      expect(maximum.time).toBe(maximum.end - 1);
      expect(maximum.altitude).toBeGreaterThan(60);
    });

    it.each(['2024-04-17T20:00:00Z', '2024-03-31T12:00:00Z', '2024-10-27T12:00:00Z'])('finds the highest calculated position within the Frankfurt day for %s', date => {
      const maximum = dailyMoonMaximum(Date.parse(date));
      expect(maximum.time).toBeGreaterThanOrEqual(maximum.start);
      expect(maximum.time).toBeLessThan(maximum.end);
      expect(maximum.altitude).toBeCloseTo(horizon(maximum.time).altitude, 8);
      expect(maximum.azimuth).toBeCloseTo(horizon(maximum.time).azimuth, 8);
      for (let time = maximum.start; time < maximum.end; time += HOUR / 6) {
        expect(maximum.altitude).toBeGreaterThanOrEqual(horizon(time).altitude - 1e-6);
      }
      if (maximum.time > maximum.start + 60000 && maximum.time < maximum.end - 60000) {
        expect(maximum.altitude).toBeGreaterThan(horizon(maximum.time - 60000).altitude);
        expect(maximum.altitude).toBeGreaterThan(horizon(maximum.time + 60000).altitude);
      }
      expect(dailyMoonMaximum(maximum.start).altitude).toBe(maximum.altitude);
    });
  });

  it('uses calendar steps, clamps month ends and discloses DST gaps', () => {
    expect(new Date(calendarStep(Date.parse('2024-01-31T11:00:00Z'), 'month', 1).time).toISOString()).toBe('2024-02-29T11:00:00.000Z');
    const gap = calendarStep(Date.parse('2024-03-30T01:30:00Z'), 'day', 1);
    expect(gap.dstAdjusted).toBe(true);
    expect(new Date(gap.time).toISOString()).toBe('2024-03-31T01:00:00.000Z');
  });
});

describe('sky matching', () => {
  it('chooses a calculated visible candidate near the requested time', () => {
    const start = Date.parse('2024-04-17T20:00:00Z');
    expect(horizon(start).altitude).toBeGreaterThan(0);
    const nominal = calendarStep(start, 'week', 1).time;
    const result = findSkyMatch(start, nominal);
    expect(result).not.toBeNull();
    expect(Math.abs(result.offset)).toBeLessThanOrEqual(18 * HOUR);
    expect(horizon(result.time).altitude).toBeGreaterThanOrEqual(0);
    expect(result.separation).toBeCloseTo(angularSeparation(horizon(start), horizon(result.time)), 6);
    expect(result.separation).toBeLessThan(angularSeparation(horizon(start), horizon(nominal)));
  });

  it('discloses a below-horizon reference and does not invent an unavailable candidate', () => {
    const hidden = () => ({ altitude: -10, azimuth: 180 });
    expect(findSkyMatch(0, HOUR, hidden)).toBeNull();
    const mixed = time => ({ altitude: time === 0 ? -1 : 5, azimuth: 180 });
    expect(findSkyMatch(0, 100 * HOUR, mixed).referenceVisible).toBe(false);
    expect(findSkyMatch(0, 100 * HOUR, mixed).close).toBe(false);
  });

  it('keeps real day, week, month and year matches within the search window', () => {
    const start = Date.parse('2024-04-17T20:00:00Z');
    for (const unit of ['day', 'week', 'month', 'year']) {
      const nominal = calendarStep(start, unit, 1).time;
      const match = findSkyMatch(start, nominal);
      expect(match).not.toBeNull();
      expect(Math.abs(match.offset)).toBeLessThanOrEqual(18 * HOUR);
      expect(horizon(match.time).altitude).toBeGreaterThanOrEqual(0);
    }
  });

  it('does not refine beyond the 18-hour boundary', () => {
    const start = -100 * HOUR;
    const nominal = 0;
    const synthetic = time => time === start
      ? { altitude: 90, azimuth: 0 }
      : { altitude: (time + 18 * HOUR) / HOUR, azimuth: 0 };
    const match = findSkyMatch(start, nominal, synthetic);
    expect(match.time).toBe(18 * HOUR);
  });
});

describe('time animation', () => {
  it('continues playback during a step and after retargeting', () => {
    const animator = new TimeAnimator(0);
    animator.retarget(100, 0, 1000);
    animator.advance(10);
    expect(animator.sample(500)).toBe(60);
    animator.retarget(200, 500, 1000);
    expect(animator.sample(500)).toBe(60);
    animator.advance(10);
    expect(animator.sample(1000)).toBe(140);
    expect(animator.sample(1500)).toBe(210);
    animator.advance(10);
    expect(animator.sample(1600)).toBe(220);
  });

  it('samples intermediate timestamps and retargets from the current value without jumping', () => {
    const animator = new TimeAnimator(0);
    animator.retarget(100, 0, 1000);
    expect(animator.sample(0)).toBe(0);
    expect(animator.sample(500)).toBe(50);
    animator.retarget(200, 500, 1000);
    expect(animator.sample(500)).toBe(50);
    expect(animator.sample(1000)).toBe(125);
    expect(animator.sample(1500)).toBe(200);
    expect(animator.transition).toBeNull();
  });
});

describe('declination timeline', () => {
  it('computes geocentric declination matching the orbital planes view', () => {
    for (const iso of ['2024-04-17T20:00:00Z', '2026-12-26T10:00:00Z', '2027-06-15T00:00:00Z']) {
      const timestamp = Date.parse(iso);
      expect(moonDeclination(timestamp)).toBeCloseTo(lunarOrbitGeometry(timestamp).declination, 8);
    }
  });

  it('builds a 12-month sinusoidal declination series with month ticks', () => {
    const input = Date.parse('2026-12-26T12:00:00Z');
    const expectedStart = localDayBounds(input).start;
    const expectedEnd = calendarStep(expectedStart, 'year', 1).time;
    const series = declinationSeries(input);
    expect(series.start).toBe(expectedStart);
    expect(series.end).toBe(expectedEnd);
    expect(series.points.length).toBeGreaterThanOrEqual(720);
    expect(series.points.length).toBeLessThanOrEqual(740);
    expect(series.points[0].time).toBe(series.start);
    expect(series.points[series.points.length - 1].time).toBe(series.end);

    let zeroCrossings = 0;
    for (let i = 1; i < series.points.length; i++) {
      expect(series.points[i].time).toBeGreaterThan(series.points[i - 1].time);
      const prev = series.points[i - 1].declination;
      const curr = series.points[i].declination;
      if ((prev < 0 && curr >= 0) || (prev > 0 && curr <= 0)) zeroCrossings++;
    }
    expect(zeroCrossings).toBeGreaterThanOrEqual(24);
    expect(series.max).toBeGreaterThan(17);
    expect(series.min).toBeLessThan(-17);
    expect(series.max).toBeLessThanOrEqual(30);
    expect(series.min).toBeGreaterThanOrEqual(-30);
    expect(series.monthTicks.length).toBeGreaterThanOrEqual(12);
    expect(series.monthTicks.length).toBeLessThanOrEqual(13);
    for (const tick of series.monthTicks) {
      expect(tick.time).toBeGreaterThanOrEqual(series.start);
      expect(tick.time).toBeLessThanOrEqual(series.end);
    }
  });

  it('builds SVG line and area paths closed to the equator', () => {
    const { linePath, areaPath } = buildDeclinationPaths(
      [{ time: 0, declination: 10 }, { time: 1, declination: -10 }],
      t => t * 100,
      d => 50 - d,
      50,
    );
    expect(linePath).toBe('M 0.0 40.0 L 100.0 60.0');
    expect(areaPath).toBe('M 0.0 50.0 L 0.0 40.0 L 100.0 60.0 L 100.0 50.0 Z');
    expect(buildDeclinationPaths([], t => t, d => d, 50)).toEqual({ linePath: '', areaPath: '' });
  });
});
