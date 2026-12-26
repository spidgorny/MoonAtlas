import { calendarStep, declinationSeries, formatShortDate, HOUR, localDayBounds, moonDeclination } from './astronomy.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PAD_LEFT = 36;
const PAD_RIGHT = 12;
const PAD_TOP = 16;
const PAD_BOTTOM = 18;
const Y_LIMIT = 30;
const DAY_MS = 24 * HOUR;

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

function formatDeclination(deg) {
  return `${deg >= 0 ? '+' : '−'}${Math.abs(deg).toFixed(1)}°`;
}

export function buildDeclinationPaths(points, projectX, projectY, zeroY) {
  if (!points.length) return { linePath: '', areaPath: '' };
  const coords = points.map(point => [projectX(point.time).toFixed(1), projectY(point.declination).toFixed(1)]);
  const linePath = coords.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
  const firstX = coords[0][0];
  const lastX = coords[coords.length - 1][0];
  const zero = zeroY.toFixed(1);
  const areaPath = `M ${firstX} ${zero} ${coords.map(([x, y]) => `L ${x} ${y}`).join(' ')} L ${lastX} ${zero} Z`;
  return { linePath, areaPath };
}

export class DeclinationTimeline {
  constructor({ svg, rangeEl, readoutEl, todayKeyEl, onSelectTime }) {
    this.svg = svg;
    this.rangeEl = rangeEl;
    this.readoutEl = readoutEl;
    this.todayKeyEl = todayKeyEl;
    this.onSelectTime = onSelectTime;
    this.series = null;
    this.width = 0;
    this.height = 0;
    this.lastDisplayed = null;
    this.lastDeclination = null;
    this.lastRealNow = null;
    this.lastTodayUpdate = -Infinity;
    this.hovering = false;
    this.elements = {};

    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerLeave = this.handlePointerLeave.bind(this);
    this.handleClick = this.handleClick.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);

    this.svg.addEventListener('pointermove', this.handlePointerMove);
    this.svg.addEventListener('pointerleave', this.handlePointerLeave);
    this.svg.addEventListener('click', this.handleClick);
    this.svg.addEventListener('keydown', this.handleKeyDown);

    this.measure();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const prevW = this.width;
        const prevH = this.height;
        this.measure();
        if (this.series && (this.width !== prevW || this.height !== prevH)) {
          this.renderSeries();
          this.updateMarkers(this.lastDisplayed, this.lastRealNow, this.lastDeclination, true);
        }
      });
      this.resizeObserver.observe(this.svg);
    }
  }

  measure() {
    this.width = Math.max(320, Math.round(this.svg.clientWidth || 860));
    this.height = Math.max(72, Math.round(this.svg.clientHeight || 92));
    this.plotWidth = this.width - PAD_LEFT - PAD_RIGHT;
    this.plotHeight = this.height - PAD_TOP - PAD_BOTTOM;
  }

  projectX(time) {
    const ratio = (time - this.series.start) / (this.series.end - this.series.start);
    return PAD_LEFT + Math.max(0, Math.min(1, ratio)) * this.plotWidth;
  }

  projectY(declination) {
    const clamped = Math.max(-Y_LIMIT, Math.min(Y_LIMIT, declination));
    return PAD_TOP + ((Y_LIMIT - clamped) / (2 * Y_LIMIT)) * this.plotHeight;
  }

  timeFromClientX(clientX) {
    if (!this.series) return null;
    const rect = this.svg.getBoundingClientRect();
    if (!rect.width) return null;
    const svgX = (clientX - rect.left) * (this.width / rect.width);
    if (svgX < PAD_LEFT || svgX > this.width - PAD_RIGHT) return null;
    const ratio = (svgX - PAD_LEFT) / this.plotWidth;
    return Math.round(this.series.start + Math.max(0, Math.min(1, ratio)) * (this.series.end - this.series.start));
  }

  renderSeries() {
    this.svg.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
    this.svg.textContent = '';
    const zeroY = this.projectY(0);
    const { linePath, areaPath } = buildDeclinationPaths(
      this.series.points,
      time => this.projectX(time),
      dec => this.projectY(dec),
      zeroY,
    );

    const plotBottom = PAD_TOP + this.plotHeight;
    const areaEl = svgEl('path', {
      class: 'declination-area',
      d: areaPath,
      fill: 'rgba(233, 213, 165, 0.11)',
    });
    this.svg.appendChild(areaEl);

    const gridGroup = svgEl('g', { class: 'declination-grid' });
    for (const deg of [30, 15, 0, -15, -30]) {
      const y = this.projectY(deg).toFixed(1);
      if (deg === 0) {
        gridGroup.appendChild(svgEl('line', {
          x1: PAD_LEFT, y1: y, x2: this.width - PAD_RIGHT, y2: y,
          stroke: '#85c9bb', 'stroke-opacity': 0.45, 'stroke-width': 1,
        }));
      } else {
        const major = Math.abs(deg) === 30;
        gridGroup.appendChild(svgEl('line', {
          x1: PAD_LEFT, y1: y, x2: this.width - PAD_RIGHT, y2: y,
          stroke: 'rgba(198, 216, 190, 1)',
          'stroke-opacity': major ? 0.18 : 0.08,
          'stroke-dasharray': major ? '3 3' : '2 4',
          'stroke-width': 1,
        }));
      }
      if (deg === 30 || deg === 0 || deg === -30) {
        const labelText = deg === 0 ? '0°' : deg > 0 ? '+30°' : '−30°';
        const label = svgEl('text', {
          x: PAD_LEFT - 6,
          y: (Number(y) + 3).toFixed(1),
          'text-anchor': 'end',
          'font-size': 9,
          fill: deg === 0 ? '#85c9bb' : '#9fb19e',
        });
        label.textContent = labelText;
        gridGroup.appendChild(label);
      }
    }
    this.svg.appendChild(gridGroup);

    const axisGroup = svgEl('g', { class: 'declination-months' });
    let lastLabelX = -Infinity;
    for (const tick of this.series.monthTicks) {
      const x = this.projectX(tick.time);
      axisGroup.appendChild(svgEl('line', {
        x1: x.toFixed(1), y1: PAD_TOP, x2: x.toFixed(1), y2: plotBottom + 3,
        stroke: 'rgba(198, 216, 190, 0.14)', 'stroke-width': 1,
      }));
      if (x - lastLabelX >= 28 && x <= this.width - PAD_RIGHT - 4) {
        const label = svgEl('text', {
          x: x.toFixed(1),
          y: this.height - 4,
          'text-anchor': x < PAD_LEFT + 18 ? 'start' : 'middle',
          'font-size': 9,
          fill: '#adbfaa',
        });
        label.textContent = tick.label;
        axisGroup.appendChild(label);
        lastLabelX = x;
      }
    }
    this.svg.appendChild(axisGroup);

    const curveEl = svgEl('path', {
      class: 'declination-curve',
      d: linePath,
      fill: 'none',
      stroke: '#e9d5a5',
      'stroke-width': 1.75,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    });
    this.svg.appendChild(curveEl);

    const todayGroup = svgEl('g', { class: 'today-marker' });
    const todayLine = svgEl('line', {
      y1: PAD_TOP, y2: plotBottom,
      stroke: '#85c9bb', 'stroke-width': 1.5,
    });
    const todayDot = svgEl('circle', {
      r: 3.8, fill: '#85c9bb', stroke: '#14241d', 'stroke-width': 1.5,
    });
    const todayText = svgEl('text', {
      y: PAD_TOP - 4,
      fill: '#9ee1df',
      'font-size': 9.5,
      'font-weight': 700,
    });
    todayText.textContent = 'Today';
    todayGroup.append(todayLine, todayDot, todayText);
    this.svg.appendChild(todayGroup);

    const currentGroup = svgEl('g', { class: 'current-marker' });
    const currentLine = svgEl('line', {
      y1: PAD_TOP, y2: plotBottom,
      stroke: '#f0d7a5', 'stroke-width': 1.25, 'stroke-opacity': 0.85,
    });
    const currentDot = svgEl('circle', {
      r: 4.2, fill: '#f0d7a5', stroke: '#14241d', 'stroke-width': 1.5,
    });
    currentGroup.append(currentLine, currentDot);
    this.svg.appendChild(currentGroup);

    const hoverGroup = svgEl('g', { class: 'hover-marker', hidden: '' });
    hoverGroup.setAttribute('hidden', '');
    const hoverLine = svgEl('line', {
      y1: PAD_TOP, y2: plotBottom,
      stroke: '#e9e0ca', 'stroke-width': 1, 'stroke-dasharray': '2 3', 'stroke-opacity': 0.7,
    });
    const hoverDot = svgEl('circle', {
      r: 3.5, fill: 'none', stroke: '#e9e0ca', 'stroke-width': 1.5,
    });
    hoverGroup.append(hoverLine, hoverDot);
    this.svg.appendChild(hoverGroup);

    this.elements = {
      todayGroup, todayLine, todayDot, todayText,
      currentGroup, currentLine, currentDot,
      hoverGroup, hoverLine, hoverDot,
    };

    if (this.rangeEl) {
      this.rangeEl.textContent = `${formatShortDate(new Date(this.series.start))} – ${formatShortDate(new Date(this.series.end))}`;
    }
    this.svg.dataset.start = String(this.series.start);
    this.svg.dataset.end = String(this.series.end);
    this.svg.dataset.pointCount = String(this.series.points.length);
  }

  updateMarkers(displayedTimestamp, realNow, declination, forceToday = false) {
    if (!this.series || !this.elements.currentGroup) return;

    const todayVisible = realNow >= this.series.start && realNow <= this.series.end;
    if (forceToday || Math.abs(realNow - this.lastTodayUpdate) > 60000 || this.svg.dataset.todayVisible !== String(todayVisible)) {
      if (todayVisible) {
        const xToday = this.projectX(realNow);
        const yToday = this.projectY(moonDeclination(realNow));
        this.elements.todayGroup.removeAttribute('hidden');
        this.elements.todayLine.setAttribute('x1', xToday.toFixed(1));
        this.elements.todayLine.setAttribute('x2', xToday.toFixed(1));
        this.elements.todayDot.setAttribute('cx', xToday.toFixed(1));
        this.elements.todayDot.setAttribute('cy', yToday.toFixed(1));
        this.elements.todayText.setAttribute('x', xToday.toFixed(1));
        const anchor = xToday < PAD_LEFT + 24 ? 'start' : xToday > this.width - PAD_RIGHT - 24 ? 'end' : 'middle';
        this.elements.todayText.setAttribute('text-anchor', anchor);
        this.svg.dataset.todayX = xToday.toFixed(1);
      } else {
        this.elements.todayGroup.setAttribute('hidden', '');
        delete this.svg.dataset.todayX;
      }
      if (this.todayKeyEl) this.todayKeyEl.hidden = !todayVisible;
      this.svg.dataset.todayVisible = String(todayVisible);
      this.lastTodayUpdate = realNow;
    }

    const xCur = this.projectX(displayedTimestamp);
    const yCur = this.projectY(declination);
    this.elements.currentLine.setAttribute('x1', xCur.toFixed(1));
    this.elements.currentLine.setAttribute('x2', xCur.toFixed(1));
    this.elements.currentDot.setAttribute('cx', xCur.toFixed(1));
    this.elements.currentDot.setAttribute('cy', yCur.toFixed(1));
    this.svg.dataset.currentX = xCur.toFixed(1);
    this.svg.dataset.declination = declination.toFixed(3);

    if (!this.hovering && this.readoutEl) {
      this.readoutEl.textContent = `${formatShortDate(new Date(displayedTimestamp))} · ${formatDeclination(declination)}`;
    }
  }

  update(displayedTimestamp, realNow = Date.now(), declination = moonDeclination(displayedTimestamp)) {
    const todayStart = localDayBounds(realNow).start;
    const todayEnd = calendarStep(todayStart, 'year', 1).time;
    const outOfRange = !this.series || displayedTimestamp < this.series.start || displayedTimestamp > this.series.end;
    if (outOfRange) {
      const anchor = displayedTimestamp >= todayStart && displayedTimestamp <= todayEnd
        ? todayStart
        : localDayBounds(displayedTimestamp).start;
      this.series = declinationSeries(anchor);
      this.measure();
      this.renderSeries();
      this.lastTodayUpdate = -Infinity;
    }
    this.lastDisplayed = displayedTimestamp;
    this.lastRealNow = realNow;
    this.lastDeclination = declination;
    this.updateMarkers(displayedTimestamp, realNow, declination, outOfRange);
  }

  handlePointerMove(event) {
    const time = this.timeFromClientX(event.clientX);
    if (time === null) {
      this.handlePointerLeave();
      return;
    }
    this.hovering = true;
    const dec = moonDeclination(time);
    const x = this.projectX(time);
    const y = this.projectY(dec);
    this.elements.hoverGroup.removeAttribute('hidden');
    this.elements.hoverLine.setAttribute('x1', x.toFixed(1));
    this.elements.hoverLine.setAttribute('x2', x.toFixed(1));
    this.elements.hoverDot.setAttribute('cx', x.toFixed(1));
    this.elements.hoverDot.setAttribute('cy', y.toFixed(1));
    if (this.readoutEl) {
      this.readoutEl.textContent = `${formatShortDate(new Date(time))} · ${formatDeclination(dec)}`;
    }
  }

  handlePointerLeave() {
    this.hovering = false;
    if (this.elements.hoverGroup) this.elements.hoverGroup.setAttribute('hidden', '');
    if (this.readoutEl && this.lastDisplayed !== null && this.lastDeclination !== null) {
      this.readoutEl.textContent = `${formatShortDate(new Date(this.lastDisplayed))} · ${formatDeclination(this.lastDeclination)}`;
    }
  }

  handleClick(event) {
    const target = this.timeFromClientX(event.clientX);
    if (target !== null && this.onSelectTime) this.onSelectTime(target);
  }

  handleKeyDown(event) {
    if (!this.series || !this.onSelectTime) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const days = event.shiftKey ? 7 : 1;
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      const base = this.lastDisplayed ?? this.series.start;
      const target = Math.max(this.series.start, Math.min(this.series.end, base + direction * days * DAY_MS));
      this.onSelectTime(target);
    } else if (event.key === 'Home') {
      event.preventDefault();
      const realNow = this.lastRealNow ?? Date.now();
      const target = realNow >= this.series.start && realNow <= this.series.end ? realNow : this.series.start;
      this.onSelectTime(target);
    }
  }

  destroy() {
    this.svg.removeEventListener('pointermove', this.handlePointerMove);
    this.svg.removeEventListener('pointerleave', this.handlePointerLeave);
    this.svg.removeEventListener('click', this.handleClick);
    this.svg.removeEventListener('keydown', this.handleKeyDown);
    this.resizeObserver?.disconnect();
  }
}
