import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { calendarStep, findSkyMatch, HOUR, observation } from '../src/astronomy.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const profile = join(root, '.moonatlas-browser-test');
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!existsSync(chrome)) throw new Error('Set CHROME_PATH to an installed Chrome or Chromium executable.');
if (existsSync(profile)) throw new Error(`Remove or rename the existing test profile before running: ${profile}`);
mkdirSync(profile);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5178', '--strictPort'], { cwd: root, stdio: 'pipe' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch('http://127.0.0.1:5178/')).ok) { ready = true; break; } }
    catch (error) { if (!(error instanceof TypeError)) throw error; }
    if (server.exitCode !== null) throw new Error('The test server exited before becoming ready.');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Test server did not start');
  browser = await puppeteer.launch({
    executablePath: chrome, headless: true, userDataDir: profile,
    args: ['--disable-background-networking', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:5178/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#altitude').textContent !== '—');
  assert.equal(await page.$eval('#render-error', el => el.hidden), true, 'WebGL rendering unavailable');
  assert.match(await page.$eval('#local-time', el => el.textContent), /CE[ST]{1,2}/);
  const skyBox = await page.$eval('#sky-canvas', el => ({ width: el.clientWidth, height: el.clientHeight }));
  assert.deepEqual(skyBox, { width: 1440, height: 1100 }, 'The sky should fill the window');
  assert.ok(await page.$eval('#orbit-canvas', el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0));
  assert.ok(await page.$eval('#planes-canvas', el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0));
  assert.ok(await page.evaluate(() => document.querySelector('#planes-canvas').getBoundingClientRect().top > document.querySelector('#orbit-canvas').getBoundingClientRect().bottom), 'Orbital planes should appear below the existing orbit view');
  const timelineLayout = await page.evaluate(() => {
    const chart = document.querySelector('#declination-chart');
    const timePanel = document.querySelector('.time-panel');
    const dock = document.querySelector('.bottom-dock');
    const obs = document.querySelector('.observation-panel');
    const right = document.querySelector('.right-stack');
    const chartRect = chart.getBoundingClientRect();
    const timeRect = timePanel.getBoundingClientRect();
    const dockRect = dock.getBoundingClientRect();
    const obsRect = obs.getBoundingClientRect();
    const rightRect = right.getBoundingClientRect();
    const curve = chart.querySelector('.declination-curve');
    const todayMarker = chart.querySelector('.today-marker');
    return {
      chartWidth: chartRect.width,
      chartHeight: chartRect.height,
      belowTimePanel: chartRect.top >= timeRect.bottom,
      dockTop: dockRect.top,
      obsBottom: obsRect.bottom,
      rightBottom: rightRect.bottom,
      curveSegments: curve ? (curve.getAttribute('d').match(/L /g) || []).length : 0,
      todayVisible: chart.dataset.todayVisible,
      todayHiddenAttr: todayMarker?.hasAttribute('hidden') ?? true,
      todayText: todayMarker?.querySelector('text')?.textContent ?? '',
      spanDays: (Number(chart.dataset.end) - Number(chart.dataset.start)) / 86400000,
    };
  });
  assert.ok(timelineLayout.chartWidth > 300 && timelineLayout.chartHeight >= 72, 'Declination chart should render with a visible box');
  assert.ok(timelineLayout.belowTimePanel, 'Declination chart should sit below the time controls');
  assert.ok(timelineLayout.dockTop > 500, 'Bottom dock should leave the central sky open at 1440x1100');
  assert.ok(timelineLayout.obsBottom <= timelineLayout.dockTop + 1 && timelineLayout.rightBottom <= timelineLayout.dockTop + 1, 'Side panels should not overlap the bottom dock');
  assert.ok(timelineLayout.curveSegments > 600, 'Declination curve should contain >600 segments');
  assert.equal(timelineLayout.todayVisible, 'true', 'Today should be visible on the initial 12-month timeline');
  assert.equal(timelineLayout.todayHiddenAttr, false, 'Today marker should not be hidden on initial load');
  assert.match(timelineLayout.todayText, /Today/);
  assert.ok(timelineLayout.spanDays >= 364 && timelineLayout.spanDays <= 367, 'Timeline should span 12 months');
  const initialPlane = await page.$eval('#planes-canvas', el => ({ moon: el.dataset.moonDirection, normal: el.dataset.planeNormal, rotation: el.dataset.earthRotation }));
  await page.focus('.right-stack');
  await page.keyboard.press('End');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.ok(await page.$eval('.right-stack', el => el.scrollTop > 0), 'The orbital views and Moon events should be keyboard-scrollable');
  await page.$eval('.right-stack', el => { el.scrollTop = 0; });
  assert.equal(await page.$$eval('select', els => els.length), 0);
  assert.equal(await page.$$eval('[data-step]', els => els.length), 10);
  assert.equal(await page.$eval('[data-step="day"][data-direction="-1"]', el => el.getAttribute('aria-label')), 'Step back one day');
  await page.click('#fullscreen');
  await page.waitForFunction(() => document.fullscreenElement !== null);
  assert.equal(await page.$eval('#fullscreen', el => el.getAttribute('aria-pressed')), 'true');
  await page.click('#fullscreen');
  await page.waitForFunction(() => document.fullscreenElement === null);
  await page.focus('#play');
  await page.keyboard.press('Space');
  assert.match(await page.$eval('#play', el => el.textContent), /Pause/);
  await page.keyboard.press('Space');
  assert.match(await page.$eval('#play', el => el.textContent), /Play/);
  await page.focus('#sky-canvas');
  const initialFrustum = await page.$eval('#orbit-canvas', el => el.dataset.viewDirection);
  const startAzimuth = Number(await page.$eval('#sky-canvas', el => el.dataset.viewAzimuth));
  await page.keyboard.press('ArrowRight');
  await new Promise(resolve => setTimeout(resolve, 100));
  const keyboardAzimuth = Number(await page.$eval('#sky-canvas', el => el.dataset.viewAzimuth));
  assert.ok(Math.abs(keyboardAzimuth - startAzimuth) > 4, 'Arrow keys should turn the sky');
  assert.notEqual(await page.$eval('#orbit-canvas', el => el.dataset.viewDirection), initialFrustum, 'The orbit frustum must follow keyboard look');
  const keyboardFrustum = await page.$eval('#orbit-canvas', el => el.dataset.viewDirection);
  await page.mouse.move(700, 500);
  await page.mouse.down();
  await page.mouse.move(760, 500, { steps: 4 });
  await page.mouse.up();
  await new Promise(resolve => setTimeout(resolve, 100));
  const mouseAzimuth = Number(await page.$eval('#sky-canvas', el => el.dataset.viewAzimuth));
  assert.ok(Math.abs(mouseAzimuth - keyboardAzimuth) > 5, 'Dragging should turn the sky');
  assert.notEqual(await page.$eval('#orbit-canvas', el => el.dataset.viewDirection), keyboardFrustum, 'The orbit frustum must follow mouse look');
  const fovBeforeZoom = Number(await page.$eval('#sky-canvas', el => el.dataset.horizontalFov));
  const cornersBeforeZoom = await page.$eval('#orbit-canvas', el => el.dataset.viewCorners);
  const timeBeforeZoom = await page.$eval('#local-time', el => el.textContent);
  await page.mouse.wheel({ deltaY: 400 });
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.ok(Number(await page.$eval('#sky-canvas', el => el.dataset.horizontalFov)) > fovBeforeZoom + 15, 'Scroll down should zoom out');
  assert.notEqual(await page.$eval('#orbit-canvas', el => el.dataset.viewCorners), cornersBeforeZoom, 'The orbit frustum should widen with zoom');
  assert.equal(await page.$eval('#sky-canvas', el => Number(el.dataset.viewAzimuth)), mouseAzimuth, 'Zoom must preserve viewing direction');
  assert.equal(await page.$eval('#local-time', el => el.textContent), timeBeforeZoom, 'Zoom must preserve time');
  await page.mouse.wheel({ deltaY: -400 });
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.ok(Math.abs(Number(await page.$eval('#sky-canvas', el => el.dataset.horizontalFov)) - fovBeforeZoom) < 1, 'Scroll up should zoom back in');
  await page.focus('#sky-canvas');
  await page.keyboard.press('-');
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.ok(Number(await page.$eval('#sky-canvas', el => el.dataset.horizontalFov)) > fovBeforeZoom + 8, 'Minus should zoom out');
  const observerBeforeTimeChange = await page.$eval('#orbit-canvas', el => el.dataset.viewObserver);
  await page.click('.date-details summary');
  await page.$eval('#date-input', el => { el.value = '2024-03-31T02:30'; });
  await page.click('#date-form button');
  assert.match(await page.$eval('#date-error', el => el.textContent), /does not exist/);
  await page.$eval('#date-input', el => { el.value = '2024-04-17T22:00'; });
  await page.click('#date-form button');
  await new Promise(resolve => setTimeout(resolve, 2600));
  assert.match(await page.$eval('#local-time', el => el.textContent), /17 Apr 2024, 22:00 CEST/);
  assert.notEqual(await page.$eval('#orbit-canvas', el => el.dataset.viewObserver), observerBeforeTimeChange, 'The observer must rotate with the simulated time');
  const updatedPlane = await page.$eval('#planes-canvas', el => ({ moon: el.dataset.moonDirection, normal: el.dataset.planeNormal, rotation: el.dataset.earthRotation, declination: Number(el.dataset.declination) }));
  assert.notEqual(updatedPlane.moon, initialPlane.moon, 'The orbital planes view must follow simulated lunar motion');
  assert.notEqual(updatedPlane.normal, initialPlane.normal, 'The instantaneous orbit plane must follow the ephemeris');
  assert.notEqual(updatedPlane.rotation, initialPlane.rotation, 'The Earth grid must follow sidereal rotation');
  assert.match(await page.$eval('#declination', el => el.textContent), new RegExp(`${Math.abs(updatedPlane.declination).toFixed(1)}°`));
  const chartDeclination = await page.$eval('#declination-chart', el => ({ dec: Number(el.dataset.declination), todayVisible: el.dataset.todayVisible }));
  assert.ok(Math.abs(chartDeclination.dec - updatedPlane.declination) < 0.05, 'Timeline declination must match orbital planes declination');
  assert.equal(chartDeclination.todayVisible, 'false', 'Today marker should be hidden when viewing 2024');
  assert.match(await page.$eval('#visibility', el => el.textContent), /ABOVE HORIZON/);
  assert.equal(await page.$eval('#sky-canvas', el => el.dataset.moonStyle), 'lit');
  assert.equal(await page.$eval('#sky-canvas', el => el.dataset.moonRimVisible), 'false', 'A well-lit Moon should not need a locating rim');
  assert.equal(await page.$eval('#sky-canvas', el => el.dataset.sunStyle), 'dashed', 'The nighttime Sun should be outlined');
  assert.ok(Number(await page.$eval('#sky-canvas', el => el.dataset.sunPathSegments)) > 0, 'The next 24 hours should include a Sun path');
  const nightSunAzimuth = Number(await page.$eval('#sky-canvas', el => el.dataset.sunAzimuth));
  const maximumForDay = await page.$eval('#sky-canvas', el => ({
    altitude: Number(el.dataset.dailyMaxAltitude), azimuth: Number(el.dataset.dailyMaxAzimuth), time: Number(el.dataset.dailyMaxTime),
  }));
  assert.ok(maximumForDay.altitude > 0 && maximumForDay.altitude < 90);
  assert.match(await page.$eval('#daily-maximum', el => el.textContent), new RegExp(`Daily max: ${maximumForDay.altitude.toFixed(1)}°`));
  const burstStart = Number(await page.$eval('#local-time', el => el.dataset.timestamp));
  for (let i = 0; i < 3; i++) await page.click('[data-step="hour"][data-direction="1"]');
  await page.click('[data-step="hour"][data-direction="-1"]');
  await new Promise(resolve => setTimeout(resolve, 2600));
  const afterHourBurst = Number(await page.$eval('#local-time', el => el.dataset.timestamp));
  assert.ok(Math.abs(afterHourBurst - (burstStart + 2 * HOUR)) < 1, 'Rapid hour clicks must add up, including reversals');
  assert.notEqual(Number(await page.$eval('#sky-canvas', el => el.dataset.sunAzimuth)), nightSunAzimuth, 'The Sun should move as simulated time changes');
  assert.notEqual(Number(await page.$eval('#sky-canvas', el => el.dataset.dailyMaxTime)), maximumForDay.time, 'The daily maximum must update at Frankfurt midnight');
  let nominalDay = afterHourBurst;
  for (let i = 0; i < 3; i++) {
    nominalDay = calendarStep(nominalDay, 'day', 1).time;
    await page.click('[data-step="day"][data-direction="1"]');
  }
  await new Promise(resolve => setTimeout(resolve, 2600));
  const expectedDay = findSkyMatch(afterHourBurst, nominalDay)?.time ?? nominalDay;
  assert.ok(Math.abs(Number(await page.$eval('#local-time', el => el.dataset.timestamp)) - expectedDay) < 1, 'Rapid day clicks must match around the accumulated nominal date without compounding offsets');
  await page.click('[data-step="week"][data-direction="1"]');
  assert.match(await page.$eval('#play', el => el.textContent), /Play/, 'Stepping while paused must remain paused');
  assert.match(await page.$eval('#match-status', el => el.textContent), /Requested: \+1 week.*from requested time/);
  await new Promise(resolve => setTimeout(resolve, 300));
  await page.click('[data-step="week"][data-direction="-1"]');
  await new Promise(resolve => setTimeout(resolve, 2600));
  assert.match(await page.$eval('#match-status', el => el.textContent), /Requested: −1 week/);
  for (const unit of ['hour', 'day', 'month', 'year']) {
    await page.click(`[data-step="${unit}"][data-direction="1"]`);
    assert.match(await page.$eval('#match-status', el => el.textContent), new RegExp(`Requested: \\+1 ${unit}`));
  }
  await page.$eval('#date-input', el => { el.value = '2024-04-08T14:00'; });
  await page.click('#date-form button');
  await new Promise(resolve => setTimeout(resolve, 2600));
  assert.equal(await page.$eval('#sky-canvas', el => el.dataset.sunStyle), 'lit', 'The daytime Sun should be a disk');
  const sunInstant = Number(await page.$eval('#local-time', el => el.dataset.timestamp));
  const expectedSun = observation(sunInstant).sunHorizon;
  const expectedSizes = observation(sunInstant);
  const renderedSizes = await page.$eval('#sky-canvas', el => ({ moon: Number(el.dataset.moonDiameter), sun: Number(el.dataset.sunDiameter) }));
  assert.equal(await page.$eval('#sky-canvas', el => el.dataset.moonRimVisible), 'true', 'The near-new Moon should have a faint locating rim');
  const rimWidth = Number(await page.$eval('#sky-canvas', el => el.dataset.moonRimWidth));
  assert.ok(rimWidth > 0 && rimWidth < 1, 'The Moon rim should be thinner than one CSS pixel');
  assert.ok(Math.abs(renderedSizes.moon - expectedSizes.moonDiameter) < 1e-8, 'The Moon mesh should subtend its calculated angular diameter');
  assert.ok(Math.abs(renderedSizes.sun - expectedSizes.sunDiameter) < 1e-8, 'The Sun mesh should subtend its calculated angular diameter');
  assert.match(await page.$eval('#apparent-sizes', el => el.textContent), /arcminutes/);
  assert.ok(Math.abs(Number(await page.$eval('#sky-canvas', el => el.dataset.sunAltitude)) - expectedSun.altitude) < 1e-6);
  const beforeFindSun = await page.$eval('#local-time', el => el.textContent);
  await page.click('#find-sun');
  await new Promise(resolve => setTimeout(resolve, 900));
  const sunCamera = await page.$eval('#sky-canvas', el => ({ azimuth: Number(el.dataset.viewAzimuth), altitude: Number(el.dataset.viewAltitude) }));
  assert.ok(Math.abs(sunCamera.azimuth - expectedSun.azimuth) < 0.1 && Math.abs(sunCamera.altitude - expectedSun.altitude) < 0.1, 'Find Sun should center its calculated direction');
  assert.equal(await page.$eval('#local-time', el => el.textContent), beforeFindSun);
  await page.$eval('#date-input', el => { el.value = '2024-04-08T21:00'; });
  await page.click('#date-form button');
  await new Promise(resolve => setTimeout(resolve, 2600));
  assert.match(await page.$eval('#visibility', el => el.textContent), /BELOW HORIZON · OUTLINED/);
  assert.notEqual(Number(await page.$eval('#sky-canvas', el => el.dataset.dailyMaxTime)), maximumForDay.time, 'The maximum must update for a different Frankfurt day');
  assert.equal(await page.$eval('#sky-canvas', el => el.dataset.moonStyle), 'dashed');
  assert.equal(await page.$eval('#sky-canvas', el => el.dataset.moonRimVisible), 'false', 'Below the horizon only the dashed outline should remain');
  const moonAzimuth = Number.parseFloat(await page.$eval('#azimuth', el => el.textContent));
  const moonAltitude = Number.parseFloat(await page.$eval('#altitude', el => el.textContent));
  await page.click('#find-moon');
  await new Promise(resolve => setTimeout(resolve, 900));
  const centered = await page.$eval('#sky-canvas', el => ({ azimuth: Number(el.dataset.viewAzimuth), altitude: Number(el.dataset.viewAltitude) }));
  assert.ok(Math.abs(centered.azimuth - moonAzimuth) < 0.1 && Math.abs(centered.altitude - moonAltitude) < 0.1, 'Find Moon should center the calculated direction');
  const cornersBeforeResize = await page.$eval('#orbit-canvas', el => el.dataset.viewCorners);
  await page.setViewport({ width: 1200, height: 900, deviceScaleFactor: 1 });
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.notEqual(await page.$eval('#orbit-canvas', el => el.dataset.viewCorners), cornersBeforeResize, 'The frustum must update after resizing');
  const beforePlay = await page.$eval('#local-time', el => el.textContent);
  const historyBeforePlayback = await page.evaluate(() => history.length);
  assert.equal(await page.$eval('[data-speed="600"]', el => el.getAttribute('aria-pressed')), 'true');
  await page.click('[data-speed="3600"]');
  assert.match(await page.$eval('#play', el => el.textContent), /Play/, 'Choosing speed while paused must not start playback');
  await page.click('#play');
  assert.match(await page.$eval('#play', el => el.textContent), /Pause/);
  assert.match(await page.$eval('#match-status', el => el.textContent), /1 simulated hour per second/);
  for (const rate of [3600, 21600, 86400]) {
    await page.click(`[data-speed="${rate}"]`);
    assert.equal(await page.$eval(`[data-speed="${rate}"]`, el => el.getAttribute('aria-pressed')), 'true');
    assert.match(await page.$eval('#play', el => el.textContent), /Pause/, 'Speed changes must not pause playback');
    const measuredRate = await page.evaluate(async () => {
      const start = Number(document.querySelector('#local-time').dataset.timestamp);
      const clock = performance.now();
      await new Promise(resolve => setTimeout(resolve, 800));
      return (Number(document.querySelector('#local-time').dataset.timestamp) - start) / (performance.now() - clock);
    });
    assert.ok(measuredRate > rate * 0.65 && measuredRate < rate * 1.35, `Expected rate ${rate}, observed ${measuredRate}`);
  }
  await page.click('[data-speed="600"]');
  const previousUrlTime = new URL(page.url()).searchParams.get('time');
  await page.waitForFunction(previous => new URL(location.href).searchParams.get('time') !== previous, {}, previousUrlTime);
  const periodicTime = Date.parse(new URL(page.url()).searchParams.get('time'));
  const displayedDuringPlayback = Number(await page.$eval('#local-time', el => el.dataset.timestamp));
  assert.ok(Math.abs(displayedDuringPlayback - periodicTime) < 2000 * 600 + 60000, 'The URL should periodically follow playback');
  for (const direction of ['1', '-1']) {
    await page.click(`[data-step="day"][data-direction="${direction}"]`);
    assert.match(await page.$eval('#play', el => el.textContent), /Pause/, 'Day steps must keep playing');
    await new Promise(resolve => setTimeout(resolve, 2600));
    const afterStep = await page.$eval('#local-time', el => el.textContent);
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.notEqual(await page.$eval('#local-time', el => el.textContent), afterStep, 'Playback must keep advancing after the day transition');
  }
  await new Promise(resolve => setTimeout(resolve, 800));
  await page.click('#play');
  const paused = await page.$eval('#local-time', el => el.textContent);
  assert.notEqual(paused, beforePlay);
  const urlTimestamp = Date.parse(new URL(page.url()).searchParams.get('time'));
  const pausedTimestamp = Number(await page.$eval('#local-time', el => el.dataset.timestamp));
  assert.ok(Math.abs(urlTimestamp - pausedTimestamp) < 1, 'Pausing should save the displayed instant in the URL');
  assert.equal(await page.evaluate(() => history.length), historyBeforePlayback, 'Periodic URL updates must not add history entries');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#altitude').textContent !== '—');
  assert.equal(await page.$eval('#local-time', el => el.textContent), paused, 'The paused instant should survive reload');
  const sharedTime = '2027-08-02T09:08:00.000Z';
  await page.goto(`http://127.0.0.1:5178/?lesson=eclipse&time=${encodeURIComponent(sharedTime)}#sky`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#altitude').textContent !== '—');
  assert.equal(Number(await page.$eval('#local-time', el => el.dataset.timestamp)), Date.parse(sharedTime), 'A shared URL must override saved local time');
  assert.equal(new URL(page.url()).searchParams.get('lesson'), 'eclipse');
  assert.equal(new URL(page.url()).hash, '#sky');
  await page.click('#now');
  await new Promise(resolve => setTimeout(resolve, 2600));
  const nowTimeline = await page.$eval('#declination-chart', el => ({
    todayVisible: el.dataset.todayVisible,
    currentX: Number(el.dataset.currentX),
    time: Number(document.querySelector('#local-time').dataset.timestamp),
  }));
  assert.equal(nowTimeline.todayVisible, 'true', 'Returning to Now should show Today on the timeline');
  const chartBox = await page.$eval('#declination-chart', el => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  await page.mouse.click(chartBox.left + chartBox.width * 0.52, chartBox.top + chartBox.height * 0.5);
  await new Promise(resolve => setTimeout(resolve, 2600));
  const clickedTimeline = await page.$eval('#declination-chart', el => ({
    todayVisible: el.dataset.todayVisible,
    currentX: Number(el.dataset.currentX),
    time: Number(document.querySelector('#local-time').dataset.timestamp),
  }));
  const deltaDays = (clickedTimeline.time - nowTimeline.time) / 86400000;
  assert.ok(deltaDays > 140 && deltaDays < 220, `Clicking the middle of the timeline should jump ~6 months ahead (got ${deltaDays.toFixed(1)} days)`);
  assert.ok(clickedTimeline.currentX > nowTimeline.currentX + 200, 'Current marker should shift toward the middle of the chart');
  assert.equal(clickedTimeline.todayVisible, 'true', 'Today marker should remain visible after jumping 6 months ahead');
  const rimMeasurements = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { MoonScene } = await import('/src/scene.js');
    const moon = new MoonScene(document.createElement('canvas'), document.createElement('canvas'), document.createElement('canvas'));
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-64, 64, 64, -64, 0.1, 100);
    camera.position.z = 10;
    scene.add(moon.moonRim);
    moon.moonRim.material.uniforms.opacity.value = 1;
    const results = [];
    try {
      for (const dpr of [1, 2]) for (const radius of [2, 20]) {
        const size = 128 * dpr;
        const target = new THREE.WebGLRenderTarget(size, size);
        moon.moonRim.scale.setScalar(radius);
        moon.moonRim.material.uniforms.pixelRatio.value = dpr;
        moon.skyRenderer.setRenderTarget(target);
        moon.skyRenderer.setClearColor(0, 0);
        moon.skyRenderer.render(scene, camera);
        const pixels = new Uint8Array(size * 4);
        moon.skyRenderer.readRenderTargetPixels(target, 0, size / 2, size, 1, pixels);
        let coverage = 0;
        for (let x = size / 2; x < size; x++) coverage += pixels[x * 4 + 3] / 255;
        results.push({ dpr, radius, widthCss: coverage / dpr });
        target.dispose();
      }
    } finally {
      moon.resizeObserver.disconnect();
      moon.skyRenderer.dispose();
      moon.orbitRenderer.dispose();
      moon.planesRenderer.dispose();
    }
    return results;
  });
  for (const result of rimMeasurements) {
    assert.ok(Math.abs(result.widthCss - 0.6) < 0.12, `Rendered rim coverage should stay subpixel across zoom and density: ${JSON.stringify(result)}`);
  }
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('; ')}`);
  console.log('Browser checks passed: full-window sky and orbit, mouse/keyboard look, direct steps, dashed Moon, DST, matching, playback and persistence.');
} finally {
  if (browser) await browser.close();
  server.kill();
  rmSync(profile, { recursive: true, force: true });
}
