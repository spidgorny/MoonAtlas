import * as THREE from 'three';
import * as Astronomy from 'astronomy-engine';
import { dailyMoonMaximum, horizon, HOUR, OBSERVER } from './astronomy.js';

const RADIUS = 10;
const DEG = Math.PI / 180;
const clampAltitude = value => Math.max(-89.5, Math.min(89.5, value));

export function verticalFieldOfView(aspect, horizontal = 120) {
  return Math.min(145, 2 * Math.atan(Math.tan(horizontal * DEG / 2) / aspect) / DEG);
}

export function skyVector(azimuth, altitude, radius = RADIUS) {
  const az = azimuth * DEG;
  const alt = altitude * DEG;
  return new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)).multiplyScalar(radius);
}

export function lunarOrbitGeometry(timestamp) {
  const date = Astronomy.MakeTime(new Date(timestamp));
  const state = Astronomy.RotateState(Astronomy.Rotation_EQJ_EQD(date), Astronomy.GeoMoonState(date));
  const position = new THREE.Vector3(state.x, state.z, -state.y);
  const velocity = new THREE.Vector3(state.vx, state.vz, -state.vy);
  return {
    direction: position.clone().normalize(),
    normal: position.clone().cross(velocity).normalize(),
    declination: Math.asin(position.y / position.length()) / DEG,
    earthRotation: Astronomy.SiderealTime(date) * Math.PI / 12,
  };
}

export function orbitViewFrustum(timestamp, camera) {
  const date = Astronomy.MakeTime(new Date(timestamp));
  const rotation = Astronomy.Rotation_HOR_EQJ(date, OBSERVER);
  const toEcliptic = direction => {
    // Three.js uses east/up/south; Astronomy Engine uses north/west/up.
    const local = new Astronomy.Vector(-direction.z, -direction.x, direction.y, date);
    const vector = Astronomy.Ecliptic(Astronomy.RotateVector(rotation, local)).vec;
    return new THREE.Vector3(vector.x, vector.y, vector.z);
  };
  camera.updateMatrixWorld();
  const forward = toEcliptic(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion));
  const right = toEcliptic(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion));
  const up = toEcliptic(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
  const observer = Astronomy.Ecliptic(Astronomy.ObserverVector(date, OBSERVER, false)).vec;
  const origin = new THREE.Vector3(observer.x, observer.y, observer.z).normalize().multiplyScalar(0.6);
  const halfHeight = Math.tan(camera.fov * DEG / 2);
  const halfWidth = halfHeight * camera.aspect;
  const length = Math.min(1.15, 2.8 / Math.hypot(1, halfWidth, halfHeight));
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) =>
    origin.clone().addScaledVector(forward, length).addScaledVector(right, x * halfWidth * length).addScaledVector(up, y * halfHeight * length));
  return { origin, forward, corners };
}

function line(points, color, opacity = 1) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
}

function sphere(radius, color) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
}

function compassLabel(label, azimuth) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  context.fillStyle = '#d7e1d3';
  context.textAlign = 'center';
  context.font = 'bold 25px sans-serif';
  context.fillText(label, 64, 34);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
  sprite.position.copy(skyVector(azimuth, -2, 19));
  sprite.scale.set(2, 1, 1);
  return sprite;
}

export class MoonScene {
  constructor(skyCanvas, orbitCanvas, planesCanvas) {
    this.skyRenderer = new THREE.WebGLRenderer({ canvas: skyCanvas, antialias: true, alpha: true });
    this.orbitRenderer = new THREE.WebGLRenderer({ canvas: orbitCanvas, antialias: true, alpha: true });
    this.planesRenderer = new THREE.WebGLRenderer({ canvas: planesCanvas, antialias: true, alpha: true });
    for (const renderer of [this.skyRenderer, this.orbitRenderer, this.planesRenderer]) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.camera = new THREE.PerspectiveCamera(80, 1, 0.1, 100);
    this.orbitCamera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
    this.orbitCamera.position.z = 20;
    this.orbitCamera.lookAt(0, 0, 0);
    this.planesCamera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
    this.planesCamera.position.set(5, 3.8, 7);
    this.planesCamera.lookAt(0, 0, 0);
    this.sky = new THREE.Scene();
    this.orbit = new THREE.Scene();
    this.planes = new THREE.Scene();
    this.yaw = 180;
    this.pitch = 15;
    this.horizontalFov = 120;
    this.targetFov = 120;
    this.lastZoomFrame = null;
    this.initialized = false;
    this.createSky();
    this.createOrbit();
    this.createPlanes();
    this.setupLook(skyCanvas);
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(skyCanvas);
    this.resizeObserver.observe(orbitCanvas);
    this.resizeObserver.observe(planesCanvas);
  }

  resize() {
    const canvas = this.skyRenderer.domElement;
    if (canvas.clientWidth && canvas.clientHeight) {
      this.skyRenderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      this.camera.aspect = canvas.clientWidth / canvas.clientHeight;
      this.camera.fov = verticalFieldOfView(this.camera.aspect, this.horizontalFov);
      this.camera.updateProjectionMatrix();
    }
    const inset = this.orbitRenderer.domElement;
    if (inset.clientWidth && inset.clientHeight) {
      this.orbitRenderer.setSize(inset.clientWidth, inset.clientHeight, false);
      const aspect = inset.clientWidth / inset.clientHeight;
      this.orbitCamera.left = -4 * Math.max(1, aspect);
      this.orbitCamera.right = 4 * Math.max(1, aspect);
      this.orbitCamera.top = 4 * Math.max(1, 1 / aspect);
      this.orbitCamera.bottom = -4 * Math.max(1, 1 / aspect);
      this.orbitCamera.updateProjectionMatrix();
    }
    const planes = this.planesRenderer.domElement;
    if (planes.clientWidth && planes.clientHeight) {
      this.planesRenderer.setSize(planes.clientWidth, planes.clientHeight, false);
      const aspect = planes.clientWidth / planes.clientHeight;
      this.planesCamera.left = -3.4 * Math.max(1, aspect);
      this.planesCamera.right = 3.4 * Math.max(1, aspect);
      this.planesCamera.top = 3.4 * Math.max(1, 1 / aspect);
      this.planesCamera.bottom = -3.4 * Math.max(1, 1 / aspect);
      this.planesCamera.updateProjectionMatrix();
    }
  }

  setupLook(canvas) {
    let pointer = null;
    canvas.addEventListener('wheel', event => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
      this.targetFov = THREE.MathUtils.clamp(this.targetFov + pixels * 0.06, 30, 160);
    }, { passive: false });
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      pointer = { x: event.clientX, y: event.clientY };
      this.lookTransition = null;
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', event => {
      if (!pointer) return;
      this.yaw -= (event.clientX - pointer.x) * 0.18;
      this.pitch = clampAltitude(this.pitch + (event.clientY - pointer.y) * 0.18);
      pointer = { x: event.clientX, y: event.clientY };
    });
    const release = () => { pointer = null; canvas.classList.remove('dragging'); };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('lostpointercapture', release);
    canvas.addEventListener('keydown', event => {
      if (['+', '=', '-', '_'].includes(event.key)) {
        event.preventDefault();
        this.targetFov = THREE.MathUtils.clamp(this.targetFov + (event.key === '-' || event.key === '_' ? 10 : -10), 30, 160);
        return;
      }
      const moves = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] };
      if (!moves[event.key]) return;
      event.preventDefault();
      this.lookTransition = null;
      this.yaw += moves[event.key][0];
      this.pitch = clampAltitude(this.pitch + moves[event.key][1]);
    });
  }

  findMoon(data, now = performance.now()) {
    const targetYaw = this.yaw + ((((data.azimuth - this.yaw) % 360) + 540) % 360 - 180);
    this.lookTransition = { start: now, yaw: this.yaw, pitch: this.pitch, targetYaw, targetPitch: clampAltitude(data.altitude) };
  }

  createSky() {
    const backdrop = new THREE.Mesh(new THREE.SphereGeometry(45, 64, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 direction; void main(){ direction=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 direction; void main(){
        float h=normalize(direction).y;
        vec3 sky=mix(vec3(0.20,0.31,0.28),vec3(0.035,0.08,0.085),smoothstep(0.0,0.9,h));
        vec3 ground=mix(vec3(0.025,0.045,0.045),vec3(0.13,0.20,0.17),smoothstep(-0.9,0.0,h));
        gl_FragColor=vec4(mix(ground,sky,smoothstep(-0.005,0.005,h)),1.0);
      }`,
    }));
    this.sky.add(backdrop);
    const horizonPoints = [];
    for (let i = 0; i <= 360; i += 2) horizonPoints.push(skyVector(i, 0, 30));
    this.sky.add(line(horizonPoints, 0x9cae98, 0.5));
    for (const [label, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) this.sky.add(compassLabel(label, az));
    let seed = 43;
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const stars = [];
    for (let i = 0; i < 700; i++) {
      const p = skyVector(random() * 360, Math.asin(random()) / DEG, 35);
      stars.push(p.x, p.y, p.z);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
    this.sky.add(new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xc3d3c4, size: 0.045, transparent: true, opacity: 0.65 })));
    this.skyMoon = sphere(1, 0xe9e0ca);
    this.sky.add(this.skyMoon);
    this.moonRim = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: {
        pixelRatio: { value: this.skyRenderer.getPixelRatio() },
        widthCss: { value: 0.6 },
        opacity: { value: 0.55 },
      },
      vertexShader: 'varying vec2 point; void main(){ point=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 point; uniform float pixelRatio; uniform float widthCss; uniform float opacity;
        void main(){
          float radius=length(point);
          float unitsPerPixel=max(length(vec2(dFdx(radius),dFdy(radius)))*pixelRatio,0.000001);
          float inside=(1.0-radius)/unitsPerPixel;
          float coverage=clamp(inside+0.5,0.0,1.0)-clamp(inside-widthCss+0.5,0.0,1.0);
          gl_FragColor=vec4(vec3(0.82,0.86,0.79),coverage*opacity);
        }`,
    }));
    this.moonRim.renderOrder = 1;
    this.sky.add(this.moonRim);
    const dashes = [];
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI * 2 / 24;
      const b = (i + 0.57) * Math.PI * 2 / 24;
      dashes.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0), new THREE.Vector3(Math.cos(b), Math.sin(b), 0));
    }
    this.skyOutline = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(dashes), new THREE.LineBasicMaterial({ color: 0xeee4c9 }));
    this.sky.add(this.skyOutline);
    this.skySun = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ color: 0xffc15e }));
    this.sunOutline = new THREE.LineSegments(this.skyOutline.geometry.clone(), new THREE.LineBasicMaterial({ color: 0xffc15e }));
    this.sky.add(this.skySun, this.sunOutline);
    this.skyLight = new THREE.DirectionalLight(0xfff1d4, 3.2);
    this.sky.add(this.skyLight, this.skyLight.target, new THREE.AmbientLight(0x69716c, 0.22));
    this.path = new THREE.Group();
    this.sunPath = new THREE.Group();
    this.sky.add(this.path, this.sunPath);
    this.dailyMeasure = new THREE.Group();
    this.sky.add(this.dailyMeasure);
  }

  updateDailyMeasure(timestamp) {
    if (this.dailyMaximum && timestamp >= this.dailyMaximum.start && timestamp < this.dailyMaximum.end) return;
    this.dailyMaximum = dailyMoonMaximum(timestamp);
    while (this.dailyMeasure.children.length) {
      const child = this.dailyMeasure.children[0];
      this.dailyMeasure.remove(child);
      child.geometry?.dispose();
      child.material.map?.dispose();
      child.material.dispose();
    }
    const { altitude, azimuth } = this.dailyMaximum;
    this.skyRenderer.domElement.dataset.dailyMaxAltitude = String(altitude);
    this.skyRenderer.domElement.dataset.dailyMaxAzimuth = String(azimuth);
    this.skyRenderer.domElement.dataset.dailyMaxTime = String(this.dailyMaximum.time);
    if (altitude <= 0) return;
    const arc = [];
    for (let i = 0; i <= 64; i++) arc.push(skyVector(azimuth, altitude * i / 64, 11));
    this.dailyMeasure.add(line(arc, 0xf0cd88, 0.95));
    for (const height of [0, altitude]) {
      this.dailyMeasure.add(line([skyVector(azimuth - 1.5, height, 11), skyVector(azimuth + 1.5, height, 11)], 0xf0cd88));
    }
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    context.fillStyle = '#17291fed';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#f0d7a5';
    context.textAlign = 'center';
    context.font = '500 46px sans-serif';
    context.fillText(`Daily max · ${altitude.toFixed(1)}°`, 256, 63);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
    label.position.copy(skyVector(azimuth + 11, altitude / 2, 10.8));
    label.scale.set(3.5, 0.66, 1);
    this.dailyMeasure.add(label);
  }

  updatePath(timestamp) {
    for (const [group, body, color] of [
      [this.path, Astronomy.Body.Moon, 0xd8cfa8],
      [this.sunPath, Astronomy.Body.Sun, 0xffb34d],
    ]) {
      while (group.children.length) {
        const child = group.children[0];
        group.remove(child);
        child.geometry.dispose();
        child.material.dispose();
      }
      let points = [];
      const flush = () => {
        if (points.length > 1) group.add(line(points, color, 0.65));
        points = [];
      };
      for (let i = 0; i <= 96; i++) {
        const position = horizon(timestamp + i * HOUR / 4, body);
        if (position.altitude < 0) { flush(); continue; }
        points.push(skyVector(position.azimuth, position.altitude, 12));
      }
      flush();
    }
    this.skyRenderer.domElement.dataset.sunPathSegments = String(this.sunPath.children.length);
  }

  createOrbit() {
    const points = [];
    for (let i = 0; i <= 128; i++) {
      const angle = i / 128 * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * 2.45, Math.sin(angle) * 2.45, 0));
    }
    this.orbit.add(line(points, 0xa6b8a5, 0.5));
    this.earth = sphere(0.58, 0x729f91);
    this.moon = sphere(0.19, 0xe8ddc4);
    this.orbit.add(this.earth, this.moon);
    this.orbitLight = new THREE.DirectionalLight(0xffefd0, 3);
    this.orbit.add(this.orbitLight, this.orbitLight.target, new THREE.AmbientLight(0x5c6c68, 0.4));
    this.sunMarker = new THREE.Mesh(new THREE.CircleGeometry(0.22, 32), new THREE.MeshBasicMaterial({ color: 0xf3cf88 }));
    this.orbit.add(this.sunMarker);
    this.sunRay = line([new THREE.Vector3(0, 0, -0.5), new THREE.Vector3(1, 0, -0.5)], 0xd8c69b, 0.4);
    this.orbit.add(this.sunRay);
    this.viewFrustum = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(54), 3)),
      new THREE.LineBasicMaterial({ color: 0x9ee1df, transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.viewFrustum.renderOrder = 2;
    this.observerMarker = new THREE.Mesh(new THREE.CircleGeometry(0.065, 20), new THREE.MeshBasicMaterial({ color: 0x9ee1df, depthTest: false }));
    this.observerMarker.renderOrder = 3;
    this.orbit.add(this.viewFrustum, this.observerMarker);
  }

  createPlanes() {
    const ring = (radius, color, opacity) => {
      const points = [];
      for (let i = 0; i <= 128; i++) {
        const angle = i * Math.PI * 2 / 128;
        points.push(new THREE.Vector3(radius * Math.cos(angle), 0, radius * Math.sin(angle)));
      }
      return line(points, color, opacity);
    };
    const plane = (color, opacity) => {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(2.45, 80),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      return mesh;
    };
    this.planes.add(plane(0x74baae, 0.1), ring(2.45, 0x85c9bb, 0.8));
    this.lunarPlane = new THREE.Group();
    this.lunarPlane.add(plane(0xe4c580, 0.09), ring(2.45, 0xe9d5a5, 0.9));
    this.planes.add(this.lunarPlane);
    this.planesEarth = sphere(0.52, 0x729f91);
    this.planesMoon = sphere(0.17, 0xe8ddc4);
    this.planes.add(this.planesEarth, this.planesMoon);
    this.planes.add(new THREE.AmbientLight(0xffffff, 1.5));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(3, 5, 6);
    this.planes.add(light);
    const grid = new THREE.Group();
    for (const latitude of [-45, 0, 45]) {
      const circle = ring(0.525 * Math.cos(latitude * DEG), 0xcee0d2, 0.65);
      circle.position.y = 0.525 * Math.sin(latitude * DEG);
      grid.add(circle);
    }
    for (let longitude = 0; longitude < 180; longitude += 45) {
      const meridian = ring(0.526, 0xcee0d2, 0.65);
      meridian.rotation.z = Math.PI / 2;
      meridian.rotation.y = longitude * DEG;
      grid.add(meridian);
    }
    this.earthGrid = grid;
    this.planes.add(grid);
    this.planes.add(line([new THREE.Vector3(0, -0.85, 0), new THREE.Vector3(0, 0.85, 0)], 0x85c9bb, 0.8));
    this.declinationLine = line([new THREE.Vector3(), new THREE.Vector3()], 0xf2d88f);
    this.planes.add(this.declinationLine);
  }

  updatePlanes(timestamp) {
    const geometry = lunarOrbitGeometry(timestamp);
    this.lunarPlane.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), geometry.normal);
    this.planesMoon.position.copy(geometry.direction).multiplyScalar(2.45);
    const position = this.declinationLine.geometry.attributes.position;
    position.setXYZ(0, this.planesMoon.position.x, 0, this.planesMoon.position.z);
    position.setXYZ(1, this.planesMoon.position.x, this.planesMoon.position.y, this.planesMoon.position.z);
    position.needsUpdate = true;
    this.declinationLine.geometry.computeBoundingSphere();
    this.earthGrid.rotation.y = geometry.earthRotation;
    const canvas = this.planesRenderer.domElement;
    canvas.dataset.declination = String(geometry.declination);
    canvas.dataset.moonDirection = geometry.direction.toArray().join(',');
    canvas.dataset.planeNormal = geometry.normal.toArray().join(',');
    canvas.dataset.earthRotation = String(geometry.earthRotation);
    this.planesRenderer.render(this.planes, this.planesCamera);
  }

  updateViewFrustum(timestamp) {
    const { origin, forward, corners } = orbitViewFrustum(timestamp, this.camera);
    const positions = this.viewFrustum.geometry.attributes.position;
    let index = 0;
    const edge = (a, b) => {
      positions.setXYZ(index++, a.x, a.y, a.z);
      positions.setXYZ(index++, b.x, b.y, b.z);
    };
    for (let i = 0; i < 4; i++) {
      edge(origin, corners[i]);
      edge(corners[i], corners[(i + 1) % 4]);
    }
    edge(origin, origin.clone().addScaledVector(forward, 1.8));
    positions.needsUpdate = true;
    this.viewFrustum.geometry.computeBoundingSphere();
    this.observerMarker.position.copy(origin);
    const canvas = this.orbitRenderer.domElement;
    canvas.dataset.viewDirection = forward.toArray().join(',');
    canvas.dataset.viewObserver = origin.toArray().join(',');
    canvas.dataset.viewCorners = corners.flatMap(corner => corner.toArray()).join(',');
  }

  update(timestamp, data, updatePath, now = performance.now()) {
    const zoomElapsed = this.lastZoomFrame === null ? 0 : Math.max(0, now - this.lastZoomFrame);
    this.lastZoomFrame = now;
    this.horizontalFov += (this.targetFov - this.horizontalFov) * (1 - Math.exp(-zoomElapsed / 100));
    this.camera.fov = verticalFieldOfView(this.camera.aspect, this.horizontalFov);
    this.camera.updateProjectionMatrix();
    this.skyRenderer.domElement.dataset.horizontalFov = String(2 * Math.atan(Math.tan(this.camera.fov * DEG / 2) * this.camera.aspect) / DEG);
    if (!this.initialized) {
      this.yaw = data.azimuth;
      this.pitch = clampAltitude(data.altitude);
      this.initialized = true;
    }
    if (this.lookTransition) {
      const t = Math.min(1, Math.max(0, (now - this.lookTransition.start) / 700));
      const eased = t * t * (3 - 2 * t);
      this.yaw = this.lookTransition.yaw + (this.lookTransition.targetYaw - this.lookTransition.yaw) * eased;
      this.pitch = this.lookTransition.pitch + (this.lookTransition.targetPitch - this.lookTransition.pitch) * eased;
      if (t === 1) this.lookTransition = null;
    }
    this.camera.lookAt(skyVector(this.yaw, this.pitch));
    this.skyRenderer.domElement.dataset.viewAzimuth = String((this.yaw % 360 + 360) % 360);
    this.skyRenderer.domElement.dataset.viewAltitude = String(this.pitch);
    this.updateDailyMeasure(timestamp);
    if (updatePath) this.updatePath(timestamp);
    const moonPosition = skyVector(data.azimuth, data.altitude);
    this.skyMoon.position.copy(moonPosition);
    this.skyMoon.scale.setScalar(RADIUS * Math.sin(data.moonDiameter * DEG / 2));
    this.skyOutline.scale.setScalar(RADIUS * Math.tan(data.moonDiameter * DEG / 2));
    this.skyMoon.visible = data.altitude >= 0;
    this.moonRim.position.copy(moonPosition).multiplyScalar(0.98);
    this.moonRim.lookAt(this.camera.position);
    this.moonRim.scale.setScalar(RADIUS * 0.98 * Math.tan(data.moonDiameter * DEG / 2));
    this.moonRim.visible = data.altitude >= 0 && data.illumination < 0.15;
    this.moonRim.material.uniforms.opacity.value = 0.55 * THREE.MathUtils.clamp((0.15 - data.illumination) / 0.1, 0, 1);
    this.moonRim.material.uniforms.pixelRatio.value = this.skyRenderer.getPixelRatio();
    this.skyRenderer.domElement.dataset.moonRimWidth = String(this.moonRim.material.uniforms.widthCss.value);
    this.skyRenderer.domElement.dataset.moonRimVisible = String(this.moonRim.visible);
    this.skyOutline.position.copy(moonPosition);
    this.skyOutline.lookAt(this.camera.position);
    this.skyOutline.visible = data.altitude < 0;
    this.skyRenderer.domElement.dataset.moonStyle = this.skyOutline.visible ? 'dashed' : 'lit';
    const sunRadius = 14;
    const sunPosition = skyVector(data.sunHorizon.azimuth, data.sunHorizon.altitude, sunRadius);
    this.skySun.position.copy(sunPosition);
    this.skySun.scale.setScalar(sunRadius * Math.sin(data.sunDiameter * DEG / 2));
    this.sunOutline.scale.setScalar(sunRadius * Math.tan(data.sunDiameter * DEG / 2));
    this.skySun.visible = data.sunHorizon.altitude >= 0;
    this.sunOutline.position.copy(sunPosition);
    this.sunOutline.lookAt(this.camera.position);
    this.sunOutline.visible = !this.skySun.visible;
    this.skyRenderer.domElement.dataset.sunStyle = this.skySun.visible ? 'lit' : 'dashed';
    this.skyRenderer.domElement.dataset.sunAzimuth = String(data.sunHorizon.azimuth);
    this.skyRenderer.domElement.dataset.sunAltitude = String(data.sunHorizon.altitude);
    this.skyRenderer.domElement.dataset.moonDiameter = String(2 * Math.asin(this.skyMoon.scale.x / RADIUS) / DEG);
    this.skyRenderer.domElement.dataset.sunDiameter = String(2 * Math.asin(this.skySun.scale.x / sunRadius) / DEG);
    const sunDirection = skyVector(data.sunHorizon.azimuth, data.sunHorizon.altitude, 100);
    this.skyLight.position.copy(moonPosition).add(sunDirection);
    this.skyLight.target.position.copy(moonPosition);
    const moon = data.moonVector;
    const sun = data.sunVector;
    const moonLength = Math.hypot(moon.x, moon.y, moon.z);
    const sunLength = Math.hypot(sun.x, sun.y, sun.z);
    this.moon.position.set(moon.x / moonLength * 2.45, moon.y / moonLength * 2.45, moon.z / moonLength * 2.45);
    this.orbitLight.position.set(sun.x / sunLength * 15, sun.y / sunLength * 15, sun.z / sunLength * 15);
    this.sunMarker.position.set(sun.x / sunLength * 3.05, sun.y / sunLength * 3.05, 1);
    this.sunRay.rotation.z = Math.atan2(sun.y, sun.x);
    this.sunRay.scale.x = 3.05;
    this.updateViewFrustum(timestamp);
    this.updatePlanes(timestamp);
    this.skyRenderer.render(this.sky, this.camera);
    this.orbitRenderer.render(this.orbit, this.orbitCamera);
  }
}
