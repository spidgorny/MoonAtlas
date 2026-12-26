import './style.css';
import { HOUR, calendarStep, events, findSkyMatch, formatEvent, formatLocal, fromBerlinParts, moonDeclination, observation } from './astronomy.js';
import { TimeAnimator } from './animation.js';
import { MoonScene } from './scene.js';
import { DeclinationTimeline } from './timeline.js';

const app = document.querySelector('#app');
const units = ['hour', 'day', 'week', 'month', 'year'];
const playbackSpeeds = [
  { rate: 600, label: '10 min/s', description: '10 simulated minutes per second' },
  { rate: 3600, label: '1 h/s', description: '1 simulated hour per second' },
  { rate: 21600, label: '6 h/s', description: '6 simulated hours per second' },
  { rate: 86400, label: '1 day/s', description: '1 simulated day per second' },
];
app.innerHTML = `
  <main class="observatory">
    <canvas id="sky-canvas" tabindex="0" role="img" aria-label="Frankfurt ground sky with calculated Moon and Sun positions and paths. Drag or use arrow keys to look around. Scroll or use plus and minus keys to zoom. Bodies below the horizon are outlined."></canvas>
    <div class="hud">
      <header class="topbar">
        <div class="brand"><span class="brand-mark">◒</span><span>moon<em>atlas</em><small>A FIELD GUIDE TO THE SKY</small></span></div>
        <div class="header-location"><span class="location-dot"></span> FRANKFURT, GERMANY <span class="muted-separator">/</span> 50.1109° N · 8.6821° E</div>
        <div class="header-end"><div class="header-time"><span class="overline">LOCAL TIME · EUROPE/BERLIN</span><strong id="local-time">—</strong></div><button id="fullscreen" type="button" aria-pressed="false">⛶ &nbsp; Fullscreen</button></div>
      </header>
      <aside class="glass observation-panel" aria-label="Moon information">
        <div class="panel-heading"><span class="overline">YOUR LUNAR OBSERVATORY</span><span class="asterisk">✳</span></div>
        <p class="panel-kicker">A closer look at</p><h1>our Moon<span class="asterisk">.</span></h1>
        <div class="phase-section">
          <div><span class="overline">LUNAR PHASE</span><h2 id="phase-name">—</h2><p><strong id="illumination">—</strong> illuminated</p></div>
          <svg class="phase-icon" viewBox="0 0 100 100" role="img" aria-label="Illustration of the current lunar phase"><circle cx="50" cy="50" r="40" fill="#36443b"/><path id="phase-shape" fill="#e9ddbf"/><circle cx="50" cy="50" r="40" fill="none" stroke="#92a092" stroke-width=".8"/></svg>
        </div>
        <div class="metrics">
          <div><span class="overline">ALTITUDE</span><strong id="altitude">—</strong><small>above horizon</small></div>
          <div><span class="overline">AZIMUTH</span><strong id="azimuth">—</strong><small>clockwise from north</small></div>
          <div class="distance"><span class="overline">EARTH–MOON DISTANCE</span><strong id="distance">—</strong><small>center to center</small></div>
        </div>
        <div class="visibility-row"><span id="visibility">CALCULATING</span><button type="button" id="find-moon">⌖ &nbsp; Find Moon</button></div>
        <div class="visibility-row"><span id="sun-position">SUN · CALCULATING</span><button type="button" id="find-sun">☀ &nbsp; Find Sun</button></div>
        <p class="look-hint">Sky paths, next 24 hours: pale = Moon, orange = Sun. Disks use calculated apparent sizes; scroll up to inspect them. A faint rim helps locate the dark Moon; dashed outlines mark positions below the horizon.</p>
        <p class="look-hint" id="apparent-sizes"></p>
        <p class="look-hint">Drag to look around. Scroll down to zoom out, up to zoom in. Keyboard: arrow keys to look, + / − to zoom.</p>
        <p class="look-hint" id="daily-maximum">Calculating today's maximum altitude…</p>
        <details class="model-details"><summary>How to read this <span>↗</span></summary><p>Earth's rotation carries the Moon across the sky in hours. Its orbit changes the Sun–Earth–Moon angle and therefore the phase over weeks.</p><p>The ground view starts with a roughly 120° horizontal binocular field of view on wide screens. Sun and Moon disks use angular diameters calculated from observer distance and mean radii (Sun: 695,700 km; Moon: 1,737.4 km). Stars are decorative. A dashed outline shows a body's calculated direction below an ideal level horizon, not visibility through the ground. Atmospheric distortion, lunar terrain and detailed eclipse effects are not modelled.</p><p>Positions use Astronomy Engine's approximate ephemerides for central Frankfurt (50.1109° N, 8.6821° E, 112 m). Altitude and azimuth are airless, topocentric angles. Rise and set include standard refraction and lunar-disc assumptions; transit is the upper meridian crossing. Events are independently searched forward and transit may be below the horizon.</p><p>The orbit inset is Earth-centered and looks down on the ecliptic. Sizes and distances, including the Sun marker, are schematic and not to scale. The phase disk is illustrative, not the exact local limb angle. Distance is geocentric. Berlin time includes CET/CEST. Educational approximations only; not for navigation or observation planning.</p></details>
      </aside>
      <aside class="right-stack" tabindex="0" aria-label="Orbital views and Moon events; scroll for more">
        <section class="glass orbit-panel" aria-label="Earth Moon Sun orbit view">
          <div class="panel-heading"><div><span class="overline">A DIFFERENT PERSPECTIVE</span><h2>Orbit view <span>↗</span></h2></div><span class="scale-label">NOT TO SCALE</span></div>
          <canvas id="orbit-canvas" role="img" aria-label="Earth-centered schematic of the Moon, Sun and current sky-view frustum from Frankfurt"></canvas>
          <div class="orbit-key"><span><i class="earth-key"></i> Earth</span><span><i class="moon-key"></i> Moon</span><span><i class="sun-key"></i> Sun direction</span></div>
          <p><span style="color:#9ee1df">◇ Your sky view</span> · Dot: Frankfurt. Cyan lines project the camera frustum and center direction onto the ecliptic view, including through Earth. Sizes &amp; frustum length are schematic.</p>
        </section>
        <section class="glass orbit-panel planes-panel" aria-label="Moon orbit and Earth equator">
          <div class="panel-heading"><div><span class="overline">WHY THE HEIGHT CHANGES</span><h2>Orbital planes <span>↗</span></h2></div><span class="scale-label">NOT TO SCALE</span></div>
          <canvas id="planes-canvas" role="img" aria-label="Schematic Earth equator and instantaneous lunar orbital plane, with the Moon projected onto the equator"></canvas>
          <div class="planes-key"><span><i class="equator-key"></i> Earth’s equator</span><span><i class="plane-key"></i> Moon’s orbit</span></div>
          <p id="declination">Geocentric declination: calculating…</p>
          <p>The Moon moves around Earth in ≈27.3 days; its north–south position changes. The orbit plane precesses around the ecliptic in ≈18.6 years, not 27 days. Earth’s grid rotates daily. Circle, sizes and distance are schematic.</p>
        </section>
        <section class="glass events-panel" aria-label="Upcoming Moon events">
          <div class="panel-heading"><div><span class="overline">WHAT'S NEXT</span><h2>Moon events <span>↗</span></h2></div><small>from displayed time</small></div>
          <div class="event-row"><span><b>↗</b> Rise</span><strong id="rise">—</strong></div>
          <div class="event-row"><span><b>↑</b> Transit</span><strong id="transit">—</strong></div>
          <div class="event-row"><span><b>↘</b> Set</span><strong id="set">—</strong></div>
        </section>
      </aside>
      <div class="bottom-dock">
        <div class="sky-caption"><span>✳</span> GROUND VIEW <i></i> <span id="look-direction">—</span> <i></i> TRUE ANGULAR SIZES <i></i> PATHS: NEXT 24 HOURS</div>
        <section class="glass time-panel" aria-label="Time controls">
          <div class="time-heading"><div><span class="overline">TRAVEL THROUGH TIME</span><h2>Make time for the Moon.</h2></div><div class="play-actions"><button id="play" type="button">▶ &nbsp; Play</button><button id="now" type="button">↺ &nbsp; Now</button></div></div>
          <div class="speed-controls" role="group" aria-label="Playback speed"><span class="overline">PLAYBACK SPEED</span>${playbackSpeeds.map(({ rate, label, description }, index) => `<button type="button" data-speed="${rate}" aria-pressed="${index === 0}" aria-label="${description}" title="${description}">${label}</button>`).join('')}</div>
          <div class="step-controls" aria-label="Step time">
            ${units.map(unit => `<div class="step-unit" role="group" aria-label="${unit} step"><span>${unit}</span><div><button type="button" data-step="${unit}" data-direction="-1" aria-label="Step back one ${unit}" title="Step back one ${unit}">−</button><button type="button" data-step="${unit}" data-direction="1" aria-label="Step forward one ${unit}" title="Step forward one ${unit}">+</button></div></div>`).join('')}
          </div>
          <p id="match-status" class="match-status" aria-live="polite">Step by a day or more to find a similar visible sky position.</p>
          <details class="date-details"><summary>Choose a local date &amp; time</summary><form id="date-form"><label>Date and time in Frankfurt <input type="datetime-local" id="date-input" required min="1600-01-01T00:00" max="2200-12-31T23:59"></label><button type="submit">Go to time</button><span id="date-error" role="alert"></span></form></details>
        </section>
        <section class="glass declination-panel" aria-label="Moon declination timeline over the next 12 months">
          <div class="declination-header">
            <div class="declination-title">
              <span class="overline">MOON DECLINATION · NEXT 12 MONTHS</span>
              <span class="declination-range" id="declination-range">—</span>
            </div>
            <div class="declination-legend">
              <span><i class="decl-curve-key"></i> Declination</span>
              <span id="declination-today-key"><i class="decl-today-key"></i> Today</span>
              <span><i class="decl-current-key"></i> Displayed</span>
              <strong class="declination-readout" id="declination-readout">—</strong>
            </div>
          </div>
          <svg id="declination-chart" role="img" tabindex="0" aria-label="Sinusoidal graph of Moon geocentric declination over the next 12 months with today marked. Click or use arrow keys to move in time."></svg>
        </section>
      </div>
      <div id="render-error" class="render-error" role="alert" hidden></div>
    </div>
  </main>`;

const $ = selector => document.querySelector(selector);
let initialTime = Date.now();
let storageError = false;
try {
  const savedValue = localStorage.getItem('moonatlas-time');
  const saved = Number(savedValue);
  if (savedValue !== null && Number.isFinite(saved) && saved >= Date.UTC(1600, 0, 1) && saved < Date.UTC(2201, 0, 1)) initialTime = saved;
} catch (error) {
  if (!(error instanceof DOMException)) throw error;
  storageError = true;
}
const urlTime = new URL(location.href).searchParams.get('time');
const parsedUrlTime = urlTime && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(urlTime) ? Date.parse(urlTime) : NaN;
const validUrlTime = Number.isFinite(parsedUrlTime) && parsedUrlTime >= Date.UTC(1600, 0, 1) && parsedUrlTime < Date.UTC(2201, 0, 1);
if (validUrlTime) initialTime = parsedUrlTime;
const animator = new TimeAnimator(initialTime);
let playing = false;
let playbackSpeed = playbackSpeeds[0];
let pendingStep = null;
let lastFrame = performance.now();
let lastPath = -Infinity;
let lastEvents = -Infinity;
let lastSave = -Infinity;
let currentData;
let scene;
let urlError = false;

try {
  scene = new MoonScene($('#sky-canvas'), $('#orbit-canvas'), $('#planes-canvas'));
} catch (error) {
  $('#render-error').hidden = false;
  $('#render-error').textContent = `Unable to display the 3D views: ${error.message}. Enable WebGL and reload.`;
}

const timeline = new DeclinationTimeline({
  svg: $('#declination-chart'),
  rangeEl: $('#declination-range'),
  readoutEl: $('#declination-readout'),
  todayKeyEl: $('#declination-today-key'),
  onSelectTime: target => moveTo(target, `Moving to ${formatLocal(new Date(target))} from the declination timeline.`),
});

function setStatus(message) { $('#match-status').textContent = message; }
if (urlTime !== null && !validUrlTime) setStatus('The URL time is invalid or outside 1600–2200. Using your saved time or the present.');
else if (validUrlTime) setStatus('Loaded the time from the URL. Select Now to return to the present.');
else if (storageError) setStatus('Local storage is unavailable; your displayed time will not be saved.');
else if (Math.abs(initialTime - Date.now()) > 60000) setStatus('Restored your last displayed time. Select Now to return to the present.');
function saveTime() {
  if (!urlError) {
    try {
      const url = new URL(location.href);
      const iso = new Date(animator.value).toISOString();
      if (url.searchParams.get('time') !== iso) {
        url.searchParams.set('time', iso);
        history.replaceState(history.state, '', url);
      }
    } catch (error) {
      urlError = true;
      setStatus(`Unable to update the URL time: ${error.message}`);
    }
  }
  if (storageError) return;
  try {
    localStorage.setItem('moonatlas-time', String(animator.value));
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    storageError = true;
    setStatus('Local storage is unavailable; your displayed time will not be saved.');
  }
}
window.addEventListener('pagehide', saveTime);
function stopPlaying() {
  playing = false;
  $('#play').textContent = '▶  Play';
  saveTime();
}
function moveTo(timestamp, message, keepPlaying = false) {
  if (!Number.isFinite(timestamp) || new Date(timestamp).getUTCFullYear() < 1600 || new Date(timestamp).getUTCFullYear() > 2200) {
    setStatus('Time is outside the supported 1600–2200 range.');
    return;
  }
  if (!keepPlaying) stopPlaying();
  animator.retarget(timestamp, performance.now(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 1000 : 2200);
  pendingStep = null;
  setStatus(message);
  return true;
}
function offsetText(offset) {
  const mins = Math.round(Math.abs(offset) / 60000);
  return mins === 0 ? 'no offset' : `${offset < 0 ? '−' : '+'}${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

function step(unit, direction) {
  const displayed = animator.sample(performance.now());
  const continuing = animator.transition && pendingStep;
  const current = continuing ? animator.transition.to + pendingStep.nominalOffset : displayed;
  const reference = continuing ? pendingStep.reference : displayed;
  function navigate(target, nominal, message) {
    if (moveTo(target, message, true)) {
      pendingStep = { nominalOffset: nominal - target, reference };
    }
  }
  if (unit === 'hour') {
    const target = current + direction * HOUR;
    navigate(target, target, `Requested: ${direction > 0 ? '+' : '−'}1 hour. No sky match applied.`);
    return;
  }
  const nominal = calendarStep(current, unit, direction);
  const match = findSkyMatch(reference, nominal.time);
  const requested = `Requested: ${direction > 0 ? '+' : '−'}1 ${unit} (${formatLocal(new Date(nominal.time))}).`;
  const dst = nominal.dstAdjusted ? ' A nonexistent DST time was moved forward to the first valid minute.' : nominal.ambiguous ? ' The earlier occurrence of the repeated DST time was used.' : '';
  if (!match) {
    navigate(nominal.time, nominal.time, `${requested} No visible Moon found within ±18 hours; using the requested time.${dst}`);
  } else {
    const quality = match.close ? 'Close match' : match.referenceVisible ? 'No close match; nearest visible position' : 'Starting Moon was below the horizon; nearest visible position';
    navigate(match.time, nominal.time, `${requested} ${quality}: ${match.separation.toFixed(1)}° apart, ${offsetText(match.offset)} from requested time.${dst}`);
  }
}

document.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => step(button.dataset.step, Number(button.dataset.direction))));
document.querySelectorAll('[data-speed]').forEach(button => button.addEventListener('click', () => {
  playbackSpeed = playbackSpeeds.find(speed => speed.rate === Number(button.dataset.speed));
  document.querySelectorAll('[data-speed]').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
  setStatus(`${playing ? 'Playing at' : 'Playback set to'} ${playbackSpeed.description}.`);
}));
$('#find-moon').addEventListener('click', () => { if (scene && currentData) scene.findMoon(currentData); });
$('#find-sun').addEventListener('click', () => { if (scene && currentData) scene.findMoon(currentData.sunHorizon); });
$('#fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (error) {
    setStatus(`Unable to change fullscreen mode: ${error.message}`);
  }
});
document.addEventListener('fullscreenchange', () => {
  const active = Boolean(document.fullscreenElement);
  $('#fullscreen').textContent = active ? '⛶  Exit fullscreen' : '⛶  Fullscreen';
  $('#fullscreen').setAttribute('aria-pressed', String(active));
});
$('#now').addEventListener('click', () => moveTo(Date.now(), 'Returning to the current time. No sky match applied.'));
$('#play').addEventListener('click', () => {
  if (playing) { stopPlaying(); setStatus('Paused at the displayed time.'); return; }
  animator.sample(performance.now());
  animator.transition = null;
  playing = true;
  $('#play').textContent = 'Ⅱ  Pause';
  setStatus(`Playing at ${playbackSpeed.description}.`);
});
$('#date-form').addEventListener('submit', event => {
  event.preventDefault();
  const value = $('#date-input').value;
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(value);
  if (!match) { $('#date-error').textContent = 'Enter a valid local date and time.'; return; }
  const [, year, month, day, hour, minute] = match.map(Number);
  const possible = fromBerlinParts({ year, month, day, hour, minute, second: 0 });
  if (!possible.length) { $('#date-error').textContent = 'This local time does not exist when the clocks move forward. Choose another time.'; return; }
  $('#date-error').textContent = '';
  moveTo(possible[0], possible.length > 1 ? 'This time occurs twice when clocks go back; using the earlier occurrence.' : 'Moving to the selected local time. No sky match applied.');
});

function updatePhase(fraction, angle) {
  const rx = Math.max(0.001, Math.abs(2 * fraction - 1) * 40);
  const waxing = angle < 180;
  const outerSweep = waxing ? 1 : 0;
  const innerSweep = waxing ? (fraction < 0.5 ? 0 : 1) : (fraction < 0.5 ? 1 : 0);
  $('#phase-shape').setAttribute('d', `M 50 10 A 40 40 0 0 ${outerSweep} 50 90 A ${rx} 40 0 0 ${innerSweep} 50 10 Z`);
}

function frame(now) {
  if (playing) {
    animator.advance(Math.max(0, now - lastFrame) * playbackSpeed.rate);
    if (new Date(animator.value).getUTCFullYear() > 2200) {
      animator.value = Date.UTC(2201, 0, 1) - 1;
      animator.transition = null;
      stopPlaying();
      setStatus('Time is outside the supported 1600–2200 range.');
    }
  }
  lastFrame = now;
  const timestamp = animator.sample(now);
  const data = currentData = observation(timestamp);
  const updatePath = now - lastPath > 600;
  if (scene) {
    scene.update(timestamp, data, updatePath, now);
    const declination = Number($('#planes-canvas').dataset.declination);
    $('#declination').textContent = `Geocentric declination: ${declination >= 0 ? '+' : '−'}${Math.abs(declination).toFixed(1)}° · gold line to equator`;
    const maximum = scene.dailyMaximum;
    $('#daily-maximum').textContent = `Daily max: ${maximum.altitude.toFixed(1)}° at ${formatLocal(new Date(maximum.time))}. Gold measure: horizon to the day's highest Moon position.`;
    $('#look-direction').textContent = `LOOKING ${Math.round((scene.yaw % 360 + 360) % 360)}° · ${Math.round(scene.pitch)}° ALT`;
  }
  if (updatePath) lastPath = now;
  timeline.update(timestamp, Date.now(), moonDeclination(timestamp));
  $('#local-time').textContent = formatLocal(new Date(timestamp));
  $('#local-time').dataset.timestamp = String(timestamp);
  $('#phase-name').textContent = data.phaseName;
  $('#illumination').textContent = `${(data.illumination * 100).toFixed(1)}%`;
  $('#altitude').textContent = `${data.altitude.toFixed(1)}°`;
  $('#azimuth').textContent = `${data.azimuth.toFixed(1)}°`;
  $('#distance').textContent = `${Math.round(data.distance).toLocaleString('en-GB')} km`;
  $('#apparent-sizes').textContent = `Apparent diameter: Moon ${(data.moonDiameter * 60).toFixed(1)}′ · Sun ${(data.sunDiameter * 60).toFixed(1)}′ (arcminutes).`;
  $('#visibility').textContent = data.altitude >= 0 ? '● ABOVE HORIZON' : '◌ BELOW HORIZON · OUTLINED';
  $('#sun-position').textContent = `SUN · ${data.sunHorizon.altitude.toFixed(1)}° ALT · ${data.sunHorizon.azimuth.toFixed(1)}° AZ · ${data.sunHorizon.altitude >= 0 ? 'ABOVE HORIZON' : 'BELOW HORIZON · OUTLINED'}`;
  updatePhase(data.illumination, data.phase);
  if (now - lastEvents > 1000) {
    const next = events(timestamp);
    for (const name of ['rise', 'transit', 'set']) $(`#${name}`).textContent = formatEvent(next[name]);
    lastEvents = now;
  }
  if (now - lastSave > 2000) { saveTime(); lastSave = now; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
