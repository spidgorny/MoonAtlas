# Stories

## M1 Explore the Moon

### S-001 See the Moon from Frankfurt
As the user, I inspect the Moon's current position in the ground view.
Screens: 01-ground.png
Acceptance:
- [unit] Altitude and azimuth are computed for Frankfurt at the displayed instant.
- [self] The full-window sky, horizon, compass directions, visible Moon and dashed below-horizon Moon are distinguishable.
UX:
- Flow: open app -> inspect ground view -> read position and local time.
- Surface: persistent main visualization (a place to return to).
- States: below horizon is labelled and outlined; rendering failures are shown inline.
- Words: "Ground view", "Altitude", "Azimuth", "Below horizon".
- Access: the visualization has a text alternative; readings do not rely on color.
Status: done

### S-002 Inspect the orbital perspective
As the user, I inspect the Earth-Moon-Sun geometry in the orbit view.
Screens: 02-orbit.png
Depends: S-001
Acceptance:
- [self] The orbit inset stays visible with the ground sky, and Earth, Moon, Sun direction, and exaggerated scales are labelled.
UX:
- Flow: inspect the orbit inset alongside the ground view -> compare the current positions.
- Surface: persistent inset (shows details while exploring).
- States: both views remain visible; scale exaggeration is labelled.
- Words: "Orbit view", "Ground view", "Not to scale".
- Access: the orbit diagram has a text alternative and a named legend.
Status: done

### S-003 Understand the lunar phase
As the user, I read the current phase and illumination.
Screens: 01-ground.png, 02-orbit.png
Depends: S-001
Acceptance:
- [unit] Phase and illuminated fraction are calculated from the displayed instant.
UX:
- Flow: inspect phase card -> compare the lit disk with the orbit view.
- Surface: persistent inline details (shows details while exploring).
- States: named phase and percentage remain visible in both views.
- Words: "Phase", "Illumination".
- Access: phase name and percentage provide text equivalents.
Status: done

### S-004 Move through time smoothly
As the user, I step or play through simulated time.
Screens: 01-ground.png
Depends: S-001
Acceptance:
- [unit] Transitions sample calculated timestamps continuously and retarget without a jump.
- [self] Play, Pause, Now and step controls update the displayed local time.
- [self] The displayed instant is restored after reloading the app.
UX:
- Flow: use the back or forward button for a named time range, or Play -> Pause to stop -> Now to return.
- Surface: persistent control panel (repeated input while watching the result).
- States: playing and paused states are named; active transitions remain responsive.
- Words: "Play", "Pause", "Now", "Step".
- Access: all controls are keyboard-operable and labelled.
Status: done

### S-005 Find a comparable sky position
As the user, I step by days, weeks, months or years while keeping the Moon near its previous visible sky position where possible.
Screens: 03-match.png
Depends: S-004
Acceptance:
- [unit] The selected time is a real calculated instant and nearby visible candidates are compared.
- [self] The requested step, actual offset, and unavailable matches are disclosed.
UX:
- Flow: use a coarse step button -> read the Sky match explanation.
- Surface: inline status below the time controls (information requires no action).
- States: a close match, approximate match, and no visible match each have explicit text.
- Words: "Sky match", "requested", "offset".
- Access: status is readable without relying on motion or color.
Status: done

### S-006 Read local lunar events
As the user, I inspect upcoming rise, transit, and set times.
Screens: 01-ground.png
Depends: S-001
Acceptance:
- [unit] Event instants are calculated and formatted in Europe/Berlin, including DST.
- [self] An unavailable event is identified rather than invented.
UX:
- Flow: inspect the event list -> compare each upcoming event with Local time.
- Surface: inline detail panel (shows details while working).
- States: unavailable events show "Not found".
- Words: "Rise", "Transit", "Set", "Local time".
- Access: event names and times are ordinary selectable text.
Status: done

### S-007 Learn the model's conventions
As the user, I read how the ground and orbit views differ and what the model cannot show.
Screens: 01-ground.png, 02-orbit.png
Depends: S-002
Acceptance:
- [self] Exaggerated dimensions, refraction, time zone, distance reference, and model limits are disclosed.
UX:
- Flow: compare the simultaneous views -> open model details -> close them to return.
- Surface: inline explanation and expandable details (information requires no action).
- States: details open and close without losing the current view.
- Words: "How to read this", "Model and limits", "Not to scale".
- Access: details uses native keyboard-operable disclosure.
Status: done

### S-008 Look around Frankfurt's sky
As the user, I turn the ground view to follow the Moon.
Screens: 01-ground.png
Depends: S-001
Acceptance:
- [self] Dragging or using arrow keys changes the viewing direction without changing the observation time or Moon position.
- [self] Find Moon smoothly points toward the calculated Moon, including below the horizon.
- [self] The ground view uses a binocular-scale field of view and explains the below-horizon outline.
UX:
- Flow: drag the sky or focus it and use arrow keys -> inspect the direction -> Find Moon to recenter.
- Surface: full-window ground view with an inline Find Moon button.
- States: below-horizon Moon uses a dashed outline; explanatory details disclose the visual aid.
- Words: "Find Moon", "Below horizon", "Drag the sky to look around".
- Access: the sky is keyboard-focusable, arrow keys turn it, and Find Moon is a labelled button.
Status: done

## Later
- Location selection and sharing.

## Dropped
- Accounts, analytics, live APIs, and cloud services are not needed for the core lesson.
