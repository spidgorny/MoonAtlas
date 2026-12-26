import * as Astronomy from 'astronomy-engine';

export const OBSERVER = new Astronomy.Observer(50.1109, 8.6821, 112);
export const AU_KM = 149597870.7;
export const HOUR = 3600000;
const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const displayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', weekday: 'short', day: 'numeric', month: 'short',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  timeZoneName: 'short',
});
const eventFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', weekday: 'short', day: 'numeric', month: 'short',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
});
const shortDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', day: 'numeric', month: 'short', year: 'numeric',
});
const monthTickFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', month: 'short',
});

export function localParts(date) {
  const parts = Object.fromEntries(partsFormatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return Object.fromEntries(['year', 'month', 'day', 'hour', 'minute', 'second'].map(key => [key, Number(parts[key])]));
}

export function formatLocal(date) { return displayFormatter.format(date); }
export function formatEvent(date) { return date ? eventFormatter.format(date) : 'Not found'; }
export function formatShortDate(date) { return shortDateFormatter.format(date); }

// Find all instants for a wall time; daylight-saving folds can have two.
export function fromBerlinParts(parts) {
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second || 0);
  const results = [];
  for (let offset = -2; offset <= -1; offset++) {
    const time = wall + offset * HOUR;
    const check = localParts(new Date(time));
    if (['year', 'month', 'day', 'hour', 'minute', 'second'].every(key => check[key] === (parts[key] || 0))) results.push(time);
  }
  return results;
}

export function calendarStep(timestamp, unit, direction) {
  const p = localParts(new Date(timestamp));
  const local = new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second));
  if (unit === 'day' || unit === 'week') local.setUTCDate(local.getUTCDate() + direction * (unit === 'week' ? 7 : 1));
  else {
    const months = unit === 'year' ? 12 : 1;
    const day = local.getUTCDate();
    local.setUTCDate(1);
    local.setUTCMonth(local.getUTCMonth() + direction * months);
    const lastDay = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
    local.setUTCDate(Math.min(day, lastDay));
  }
  // A spring-forward wall time does not exist: advance to the first valid minute.
  for (let minutes = 0; minutes <= 120; minutes++) {
    const candidate = new Date(local.getTime() + minutes * 60000);
    const possible = fromBerlinParts({
      year: candidate.getUTCFullYear(), month: candidate.getUTCMonth() + 1, day: candidate.getUTCDate(),
      hour: candidate.getUTCHours(), minute: candidate.getUTCMinutes(), second: candidate.getUTCSeconds(),
    });
    if (possible.length) return { time: possible[0], dstAdjusted: minutes > 0, ambiguous: possible.length > 1 };
  }
  throw new Error('Unable to resolve the requested Berlin local time.');
}

export function horizon(timestamp, body = Astronomy.Body.Moon) {
  const date = new Date(timestamp);
  const equator = Astronomy.Equator(body, date, OBSERVER, true, true);
  return Astronomy.Horizon(date, OBSERVER, equator.ra, equator.dec);
}

export function localDayBounds(timestamp) {
  const { year, month, day } = localParts(new Date(timestamp));
  function midnight(wall) {
    let instant = wall;
    for (let i = 0; i < 5; i++) {
      const p = localParts(new Date(instant));
      const difference = wall - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      if (difference === 0) return instant;
      instant += difference;
    }
    throw new Error('Unable to resolve midnight for the Frankfurt day.');
  }
  return {
    start: midnight(Date.UTC(year, month - 1, day)),
    end: midnight(Date.UTC(year, month - 1, day + 1)),
  };
}

export function dailyMoonMaximum(timestamp) {
  const { start, end } = localDayBounds(timestamp);
  const interval = HOUR / 2;
  let best = { time: start, ...horizon(start) };
  function consider(time) {
    const position = horizon(time);
    if (position.altitude > best.altitude) best = { time, ...position };
    return position.altitude;
  }
  for (let time = start + interval; time < end; time += interval) consider(time);
  consider(end - 1);
  // Refine the highest sampled region; retain midnight endpoints as candidates.
  let left = Math.max(start, best.time - interval);
  let right = Math.min(end - 1, best.time + interval);
  for (let i = 0; i < 28; i++) {
    const a = left + (right - left) / 3;
    const b = right - (right - left) / 3;
    if (consider(a) < consider(b)) left = a;
    else right = b;
  }
  return { ...best, start, end };
}

export function phaseName(angle) {
  const names = ['New Moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full Moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  return names[Math.floor((angle + 22.5) / 45) % 8];
}

export function apparentDiameter(radiusKm, distanceKm) {
  return 2 * Math.asin(radiusKm / distanceKm) * 180 / Math.PI;
}

export function observation(timestamp) {
  const date = new Date(timestamp);
  const position = horizon(timestamp);
  const illumination = Astronomy.Illumination(Astronomy.Body.Moon, date);
  const phase = Astronomy.MoonPhase(date);
  return {
    ...position, phase, phaseName: phaseName(phase), illumination: illumination.phase_fraction,
    distance: Astronomy.GeoMoon(date).Length() * AU_KM,
    moonDiameter: apparentDiameter(1737.4, Astronomy.Equator(Astronomy.Body.Moon, date, OBSERVER, true, true).dist * AU_KM),
    sunDiameter: apparentDiameter(695700, Astronomy.Equator(Astronomy.Body.Sun, date, OBSERVER, true, true).dist * AU_KM),
    moonVector: Astronomy.Ecliptic(Astronomy.GeoMoon(date)).vec,
    sunVector: Astronomy.Ecliptic(Astronomy.GeoVector(Astronomy.Body.Sun, date, true)).vec,
    sunHorizon: horizon(timestamp, Astronomy.Body.Sun),
  };
}

export function events(timestamp) {
  const date = new Date(timestamp);
  const rise = Astronomy.SearchRiseSet(Astronomy.Body.Moon, OBSERVER, 1, date, 3);
  const set = Astronomy.SearchRiseSet(Astronomy.Body.Moon, OBSERVER, -1, date, 3);
  const transit = Astronomy.SearchHourAngle(Astronomy.Body.Moon, OBSERVER, 0, date);
  return { rise: rise?.date ?? null, transit: transit?.time.date ?? null, set: set?.date ?? null };
}

export function angularSeparation(a, b) {
  const rad = Math.PI / 180;
  const cos = Math.sin(a.altitude * rad) * Math.sin(b.altitude * rad) +
    Math.cos(a.altitude * rad) * Math.cos(b.altitude * rad) * Math.cos((a.azimuth - b.azimuth) * rad);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / rad;
}

export function findSkyMatch(start, nominal, getHorizon = horizon) {
  const reference = getHorizon(start);
  let best = null;
  function consider(time) {
    if (Math.abs(time - nominal) > 18 * HOUR) return;
    const position = getHorizon(time);
    if (position.altitude < 0) return;
    const separation = angularSeparation(reference, position);
    if (!best || separation < best.separation) best = { time, separation };
  }
  for (let offset = -18 * HOUR; offset <= 18 * HOUR; offset += 10 * 60000) consider(nominal + offset);
  if (best) {
    const center = best.time;
    for (let offset = -9 * 60000; offset <= 9 * 60000; offset += 60000) consider(center + offset);
  }
  return best ? { ...best, offset: best.time - nominal, referenceVisible: reference.altitude >= 0, close: reference.altitude >= 0 && best.separation <= 15 } : null;
}

export function moonDeclination(timestamp) {
  const date = Astronomy.MakeTime(new Date(timestamp));
  const vec = Astronomy.RotateVector(Astronomy.Rotation_EQJ_EQD(date), Astronomy.GeoMoon(date));
  return Math.asin(vec.z / Math.hypot(vec.x, vec.y, vec.z)) * 180 / Math.PI;
}

export function declinationSeries(startTimestamp, { months = 12, stepHours = 12 } = {}) {
  const start = localDayBounds(startTimestamp).start;
  let end;
  if (months === 12) {
    end = calendarStep(start, 'year', 1).time;
  } else {
    end = start;
    for (let i = 0; i < months; i++) end = calendarStep(end, 'month', 1).time;
  }
  const step = stepHours * HOUR;
  const points = [];
  let min = Infinity;
  let max = -Infinity;
  for (let time = start; time <= end; time += step) {
    const declination = moonDeclination(time);
    points.push({ time, declination });
    if (declination < min) min = declination;
    if (declination > max) max = declination;
  }
  if (points[points.length - 1].time !== end) {
    const declination = moonDeclination(end);
    points.push({ time: end, declination });
    if (declination < min) min = declination;
    if (declination > max) max = declination;
  }
  const { year, month, day } = localParts(new Date(start));
  const startMonthIndex = day === 1 ? month - 1 : month;
  const monthTicks = [];
  for (let m = 0; m <= months; m++) {
    const totalMonth = startMonthIndex + m;
    const y = year + Math.floor(totalMonth / 12);
    const mo = (totalMonth % 12) + 1;
    const resolved = fromBerlinParts({ year: y, month: mo, day: 1, hour: 0, minute: 0, second: 0 });
    if (!resolved.length) continue;
    const time = resolved[0];
    if (time < start || time > end) continue;
    const shortMonth = monthTickFormatter.format(new Date(time));
    const label = mo === 1 || monthTicks.length === 0 ? `${shortMonth} '${String(y).slice(-2)}` : shortMonth;
    monthTicks.push({ time, label });
  }
  return { start, end, points, monthTicks, min, max };
}
