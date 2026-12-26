# MoonAtlas

A desktop-first, offline lunar observatory for Frankfurt. Built with Three.js, Astronomy Engine and Vite.

![MoonAtlas observatory showing the ground sky view, orbital views, time controls, and 12-month Moon declination timeline](docs/screenshot.png)

```sh
npm install
npm run dev
npm test
npm run build
npm run test:browser # installed Chrome/Chromium required; set CHROME_PATH if needed
```

## Deployment preparation

`.github/workflows/pages.yml` prepares GitHub Pages deployment through GitHub Actions. **It runs only when manually dispatched, never on a push or pull request.** No deployment has been triggered.

When ready:

1. Push the **contents of `MoonAtlas/` at the root of the GitHub repository**, including the lockfile and `.github/` folder.
2. In that repository, select **Settings → Pages → Source → GitHub Actions**. The workflow reads this existing configuration; it does not enable Pages automatically.
3. Ensure the `github-pages` environment permits deployment from the default branch. Add required-reviewer protection if desired.
4. From **Actions → Deploy MoonAtlas to Pages → Run workflow**, select the default branch. Running this workflow **publishes the site**; other branches are skipped.

The workflow uses Node.js 24, `npm ci`, the unit tests, and a production build before uploading only `dist/`. Official actions are pinned to immutable commit SHAs. The build obtains its base path from Pages configuration, supporting both repository URLs such as `/MoonAtlas/` and root/custom-domain sites. No personal token or application secrets are needed; publishing uses the workflow's scoped Pages/OIDC permissions. The browser suite remains a local installed-Chrome check, not part of this deployment workflow.

To check a repository-path build locally without deploying:

```sh
npm test
npm run build -- --base /MoonAtlas/
npm run preview -- --base /MoonAtlas/
# Open the printed address with /MoonAtlas/ appended.
```

`npm run build` alone still builds for `/`, as before. Shared `?time=` URLs continue to use the current deployed path.

## Using the observatory

Open the local address printed by Vite. After loading, all ephemeris calculations happen in the browser; no live astronomy service is needed. A WebGL-capable browser is required for the visualizations. The last displayed instant is saved in browser local storage and restored on reload.

The address also updates every two seconds with `?time=<UTC ISO timestamp>`, and immediately when paused. Copy the URL to reopen the same instant; a valid URL time overrides the locally saved instant. Updates replace the current history entry rather than adding entries and preserve other query parameters and the fragment.

The full-window ground view is a navigable perspective with an approximately 120° horizontal binocular field of view on wide screens; on narrow screens the vertical field is capped. Use **Fullscreen** to also hide browser chrome. Drag the sky or focus it and use the arrow keys to look around; **Find Moon** centers the current calculated direction. A dashed outline marks the Moon below the ideal level horizon as a teaching aid, not something visible through the ground. The path shows the next 24 hours above the horizon. Stars are decorative.

The simultaneously visible orbit inset is an Earth-centered ecliptic projection with exaggerated sizes and distances, not a scale model. It uses calculated geocentric Moon and Sun directions. The phase disk illustrates illumination rather than exact lunar limb orientation. The displayed distance is Earth-center to Moon-center.

Below it, **Orbital planes** compares Earth's equator with the Moon's instantaneous geocentric orbital plane; scroll the right-hand panel if needed. The gold line projects the Moon onto the equator, illustrating its geocentric declination (not Frankfurt's altitude). The Moon's changing declination contributes to the changing daily maximum altitude. The Moon moves around Earth in about 27.3 days; the orbital plane's nodes precess around the ecliptic in about 18.6 years. Its instantaneous plane also has shorter-period perturbations. Earth's grid rotates with sidereal time. The plane comes from the ephemeris position and velocity in the equator-of-date frame; the circular track, Earth's size and Moon's distance are schematic, not to scale.

The cyan camera frustum and center ray start at a Frankfurt observer marker on the enlarged Earth. Their orientation and opening follow the actual ground camera, transformed from the local horizon to the same ecliptic-of-date frame as the Moon. They update with mouse/keyboard look, Find Moon, time changes and resizing. The inset projects the 3D frustum into its top-down view; length is schematic, and lines are drawn through Earth for clarity, not to imply visibility through the planet.

Scroll down over the sky to smoothly zoom out, or up to zoom in. With the sky focused, `-` and `+` do the same. The horizontal field ranges from 30° to 160° (subject to the portrait vertical cap); the initial view is 120°. The orbital frustum updates with zoom, which does not change observation time or viewing direction.

A gold altitude measure in the sky runs from the level horizon to the Moon's highest position during the displayed Frankfurt civil day. Its label gives the maximum angle in degrees, not a physical height. The maximum is numerically refined over midnight-to-midnight in Europe/Berlin (including 23/25-hour DST days), including boundary maxima. The information panel also gives its time. This is separate from the next-24-hour path and the next transit; the high point can already have passed.

The Sun also follows calculated airless topocentric coordinates at the same simulated instant. Its orange disk and next-24-hour above-horizon path contrast with the Moon's pale path. Below the horizon it becomes a dashed outline. **Find Sun** turns the camera toward it without changing time. The background and decorative stars do not simulate daylight.

Ground-view disks have distance-dependent angular diameters: `2 asin(radius / observerDistance)`, using mean radii of 1,737.4 km for the Moon and 695,700 km for the Sun. The Moon is rendered in front of the Sun; simulated rendering distances are arbitrary but preserve each calculated angular size. Dashed outlines use the same angular diameter. Readings are shown in arcminutes (60′ = 1°). They are small at a wide field of view; zoom in to inspect them. Atmospheric distortion, lunar terrain and detailed eclipse effects are not simulated, so this remains an educational model rather than an eclipse contact-timing tool. The orbital inset and phase icon remain schematic.

Near new Moon, a faint, antialiased **0.6 CSS-pixel** rim inside the calculated lunar limb makes the dark disk easier to find. Its screen-space thickness stays fixed with zoom and pixel density. This is a locating aid, not sunlight or earthshine; it fades away by 15% illumination. Below the horizon the separate dashed outline remains instead.

Each hour, day, week, month and year has direct back and forward buttons. Day, week, month and year steps use Berlin civil calendar time, then search ±18 hours around the requested instant for the closest visible lunar position. The chosen time, its offset, and the angular separation are shown. A close match requires a visible starting Moon and separation no greater than 15°. If there is no visible candidate the nominal time is used. DST gaps advance to the first valid minute and folds use the earlier occurrence; direct entry rejects gaps and reports folds. Time changes animate calculated instants. Results are educational approximations and not for navigation or observation planning.

Time-step buttons preserve Play or Pause: while playing, simulated time continues advancing during the animated step and afterwards.

Rapid step clicks accumulate from the pending destination, not the partially animated instant. Coarse steps accumulate their requested calendar times before sky matching, so matching offsets do not compound within a sequence of clicks. The animation retargets continuously from the current displayed instant.

Choose playback speed directly: **10 min/s**, **1 h/s**, **6 h/s**, or **1 day/s**. Rates describe simulated time per real second. Changing speed does not pause playback or change the current instant; the selected rate also applies after pausing and resuming.

Below the time controls, the **Moon declination** timeline plots the Moon's geocentric equator-of-date declination as a sinusoidal curve over 12 months, with the 0° celestial equator highlighted. A teal **Today** line marks the real current date when it falls inside the displayed window, and a gold marker tracks the displayed simulated instant. Click anywhere on the chart or focus it and use the left/right arrow keys (hold Shift for a week, or press Home) to jump in time.

Rise and set use Astronomy Engine's standard refraction and lunar-disc assumptions, unlike the airless altitude; upper transit can be below the horizon. Events are independently searched forward from the displayed instant. Supported navigation is limited to 1600–2200.

The ephemeris test compares an airless Frankfurt observation with [JPL Horizons](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27301%27&EPHEM_TYPE=%27OBSERVER%27&CENTER=%27coord%40399%27&COORD_TYPE=%27GEODETIC%27&SITE_COORD=%278.6821%2C50.1109%2C0.112%27&START_TIME=%272024-04-08%2018%3A00%27&STOP_TIME=%272024-04-08%2019%3A00%27&STEP_SIZE=%271%20h%27&QUANTITIES=%274%2C20%27&APPARENT=%27AIRLESS%27): 8 April 2024 18:00 UTC, azimuth 281.583150°, altitude −0.472574°. Horizons is a validation reference, not a runtime dependency.
