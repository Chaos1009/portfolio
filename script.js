'use strict';

const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = n => Math.min(1, Math.max(0, n));
const ease = n => n * n * (3 - 2 * n);
const ramp = (n, start, end) => ease(clamp((n - start) / (end - start)));
const focus = el => el?.focus({ preventScroll: true });

// #region Scroll tuning — times in ms, distances as fractions of the viewport height.
const motion = {
  damping: 85,          // Time constant for following wheel input. Higher feels heavier.
  resistance: .045,     // Travel needed to leave a resting position.
  settleDuration: 750,
  snapRange: .2,
  zoomStartScale: .24,  // Minimum scale. Never start smaller than the last cover.
  zoomDistance: .95,    // Scroll distance for each zoom.
  photoParallax: .9,
  foregroundParallax: .30,
  gestureGap: 180       // Silence separating two wheel gestures.
};
// #endregion

const main = $('main');
const journey = $('.journey');
const stage = $('.stage');
const home = $('#home');
const projects = $('#projects');
const timeline = $('.timeline');
const cards = all('.project-card');
const experience = $('#experience');
const jobs = all('.exp-card');
const contact = $('#contact');
const portrait = $('.contact-image-wrapper');
const contactInfo = $('.contact-info');
const cv = $('#cv');
const landscape = $('.landscape');
const [, canyon, snow, lookout] = all('.landscape img');
const menu = $('#menu');
const toggle = $('#menu-toggle');
const wordmark = $('.wordmark');
const links = all('#menu a');
const panel = $('.project-panel');
const reader = $('.project-scroll');
const lightbox = $('#lightbox');
let project = null;
let selectedJob = null;
let menuOpen = false;
let geometry;
let frame;
let currentSection;

// #region Scroll geometry
// Measure the untransformed position so resize and reverse scrolling use the same target.
function inStage(element) {
  let x = 0, y = 0;
  for (let el = element; el && el !== stage; el = el.offsetParent) {
    x += el.offsetLeft + el.clientLeft;
    y += el.offsetTop + el.clientTop;
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight };
}

// Create a viewport for the scrolling timeline
const timelineWindow = document.createElement('div');
timelineWindow.className = 'timeline-window';
timeline.before(timelineWindow);
timelineWindow.append(timeline);

function measureTimeline(width) {
  // Use the computed CSS layout to determine scroll direction
  const vertical =
    getComputedStyle(timeline).flexDirection === 'column';

  const start = vertical ? inStage(timelineWindow).y : 0;

  const span = vertical
    ? timelineWindow.clientHeight
    : width;

  const length = vertical
    ? timeline.offsetHeight
    : timeline.offsetWidth;

  const distance = Math.max(0, length - span);

  // Keep vertical scrolling at a natural 1:1 ratio
  const travel = vertical
    ? distance
    : Math.round(distance * 1.55);

  // Measure card centers along the active scroll axis
  const centers = cards.map(card => {
    const box = inStage(vertical ? card.parentElement : card);

    return vertical
      ? box.y + box.height / 2
      : box.x + box.width / 2;
  });

  return {
    vertical,
    start,
    span,
    distance,
    travel,
    centers
  };
}

function measure() {
  const height = stage.clientHeight;
  const width = stage.clientWidth;
  const previous = geometry;

  const resized = previous && (
    width !== previous.width ||
    height !== previous.height
  );

  // Preserve scroll progress during viewport resizing
  const y = resized ? previous.y : scrollY;

  const track = measureTimeline(width);
  const { travel } = track;

  const zoom = reducedMotion.matches
    ? height
    : Math.round(height * motion.zoomDistance);

  journey.style.setProperty('--travel', travel + 'px');
  journey.style.setProperty('--zoom', zoom + 'px');

  const pdf = $('.cv-wrapper').getBoundingClientRect();

  const lastCover = inStage(
    cards.at(-1).querySelector('.cover')
  );

  // Adjust the final zoom target along the active axis
  lastCover[track.vertical ? 'y' : 'x'] -= track.distance;

  geometry = {
    width,
    height,
    ...track,
    zoom,
    lastCover,

    workHeight: experience.offsetHeight,

    target: inStage(
      cards[0].querySelector('.cover')
    ),

    experience: experience.offsetTop,
    contact: contact.offsetTop,
    cv: cv.offsetTop,

    pdfTop: pdf.top + scrollY,
    pdfBottom: pdf.bottom + scrollY,

    controls: [wordmark, toggle].map(element => {
      const rect = element.getBoundingClientRect();
      const x = rect.left + rect.width / 2;

      return {
        element,
        y: rect.top + rect.height / 2,
        overPDF: x > pdf.left && x < pdf.right
      };
    })
  };

  // Define section transition intervals
  const {
    experience: work,
    contact: reach,
    cv: resume
  } = geometry;

  geometry.transitions = [
    [0, zoom],
    [zoom + travel, work],
    [reach - height, reach],
    [resume - height, resume]
  ];

  geometry.stops = [
    ...geometry.transitions.flat(),
    resume + cv.offsetHeight - height
  ];

  const rows = jobs.map(job => job.offsetTop);

  jobs.forEach((job, i) => {
    job.style.setProperty(
      '--rise',
      (rows[0] - rows[i]) + 'px'
    );
  });

  // Preserve relative scroll progress after orientation changes
  if (
    previous &&
    (
      resized ||
      geometry.stops.some(
        (stop, i) => stop !== previous.stops[i]
      )
    )
  ) {
    const i = previous.stops.findIndex(stop => stop >= y);
    const start = previous.stops[i - 1] || 0;

    const fraction =
      (y - start) / (previous.stops[i] - start || 1);

    const next = geometry.stops[i - 1] || 0;

    const destination = previous.stops.indexOf(
      pendingDestination(previous.height)
    );

    cancelMotion();

    window.scrollTo(
      0,
      i < 0
        ? geometry.stops.at(-1)
        : next + fraction * (geometry.stops[i] - next)
    );

    if (destination >= 0) {
      settle(geometry.stops[destination]);
    }
  }

  paint();
}
// #endregion

// #region About to Projects
// Both zooms crop toward a cover's center without stretching the composition.
function zoomToCover(element, target, shrink, lift = 0, minScale = 0) {
  const { width } = geometry;
  const height = element === experience ? geometry.workHeight : geometry.height;
  const endScale = Math.max(minScale, target.width / width, target.height / height);
  const scale = 1 + (endScale - 1) * shrink;
  const x = (target.x + (target.width - width * endScale) / 2) * shrink;
  const yOffset = (target.y + (target.height - height * endScale) / 2) * shrink;
  const cropX = (width - target.width / endScale) * shrink ** 3 / 2;
  const cropY = (height - target.height / endScale) * shrink ** 3 / 2;
  element.style.transform = `translate3d(${x}px, ${yOffset - lift}px, 0) scale(${scale})`;
  element.style.clipPath = `inset(${cropY}px ${cropX}px round ${13 * shrink / scale}px)`;
}

function paintHome(shrink) {
  zoomToCover(home, geometry.target, shrink);
  home.style.setProperty('--mini', ramp(shrink, 0, .16));
  home.style.opacity = 1 - ramp(shrink, .68, 1);
  home.inert = shrink >= .95;
}
// #endregion

// #region Projects to Experience
function paintExperience(release, y) {
  const zooming = !reducedMotion.matches && release < 1;
  if (zooming && release > 0) {
    // Cancel the section's natural approach from below while it is pinned.
    zoomToCover(experience, geometry.lastCover, 1 - release,
      geometry.experience - y, motion.zoomStartScale);
  } else {
    // Remove the compositing layer entirely for sharp text and normal tall-page scrolling.
    experience.style.transform = experience.style.clipPath = '';
  }
  experience.style.opacity = zooming ? ramp(release, 0, .13) : '';
  experience.style.pointerEvents = zooming && release < .8 ? 'none' : '';
  experience.style.setProperty('--mini', zooming ? 1 - ramp(release, .94, 1) : 0);
}
// #endregion

// #region Experience to Contact
function paintContact(progress) {
  // Keep the stacked portrait clear of the heading. Transform its wrapper so
  // the existing tilt and hover animation remain independent.
  const stacked = geometry.width <= 900;
  const remaining = reducedMotion.matches ? 0 : (1 - progress) * geometry.height;
  const text = motion.foregroundParallax * (stacked ? .6 : 1);
  const photo = stacked ? Math.min(motion.photoParallax, text + 22 / geometry.height) : motion.photoParallax;
  portrait.style.transform = remaining ? `translate3d(0,${remaining * photo}px,0)` : '';
  contactInfo.style.transform = remaining ? `translate3d(0,${remaining * text}px,0)` : '';
}
// #endregion

function paint() {
  const { height, zoom, travel, distance } = geometry;
  const y = geometry.y = Math.max(0, window.scrollY);
  const progress = clamp(y / zoom);
  const shrink = reducedMotion.matches ? Number(progress >= .5) : ease(progress);
  const browse = clamp((y - zoom) / (travel || 1));
  const release = ramp(y, zoom + travel, geometry.experience);
  const intoContact = ramp(y, geometry.contact - height, geometry.contact);
  const intoCV = ramp(y, geometry.cv - height, geometry.cv);
  const canyonAmount = ramp(shrink, .035, .74);

  canyon.style.opacity = canyonAmount;
  snow.style.opacity = reducedMotion.matches ? release : ramp(release, .65, 1);
  lookout.style.opacity = intoContact * (1 - intoCV);
  landscape.style.setProperty('--wash', .54 - .03 * canyonAmount + .09 * release);

  // Controls use dark ink on the light wash and white over the dark PDF toolbar.
  for (const control of geometry.controls) {
    const line = y + control.y;
    control.element.classList.toggle('on-dark', control.overPDF &&
      line > geometry.pdfTop && line < Math.min(geometry.pdfTop + 56, geometry.pdfBottom));
  }

  paintHome(shrink);
  paintExperience(release, y);
  paintContact(intoContact);

  // Move the timeline along the active scroll axis
  const offset = browse * distance;

  timeline.style.transform = geometry.vertical
    ? `translate3d(0, ${-offset}px, 0)`
    : `translate3d(${-offset}px, 0, 0)`;
  const visible = ramp(shrink, .14, .94) * (1 - ramp(release, .08, .87));
  projects.style.opacity = visible;
  projects.style.pointerEvents = visible > .75 ? 'auto' : 'none';
  const active = Math.round(browse * (cards.length - 1));
  cards.forEach((card, index) => card.parentElement.classList.toggle('current', index === active));

  const index = intoCV >= .5 ? 4 : intoContact >= .5 ? 3 : release >= .5 ? 2 : shrink >= .5 ? 1 : 0;
  if (index !== currentSection) {
    currentSection = index;
    links.forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
}

// #region Section resistance and settling
// scrollY is the only position used for rendering. A gesture has a bounded
// destination, never a second, independently scrolling canvas.
let drive = null;
let arrival = null;
let nativeStart = null;
let touching = false;
let idleTimer;

function cancelMotion() {
  clearTimeout(idleTimer);
  drive = arrival = nativeStart = null;
}

function requestPaint() {
  if (!frame) frame = requestAnimationFrame(tick);
}

function settle(to) {
  const from = scrollY;

  if (Math.abs(to - from) <= 1) {
    drive = null;
    return;
  }

  const fraction = clamp(
    Math.abs(to - from) / geometry.height
  );

  const duration = Math.max(
    280,
    motion.settleDuration * Math.sqrt(fraction)
  );

  drive = {
    from,
    to,
    startedAt: performance.now(),
    duration
  };

  requestPaint();
}

function pendingDestination(height) {
  if (!drive || drive.to !== undefined) return drive?.to;

  const y = scrollY;
  const range = height * motion.snapRange;

  if (Math.abs(y - drive.end) <= range) {
    return drive.end;
  }

  if (Math.abs(y - drive.start) <= range) {
    return drive.start;
  }

  return y;
}

function tick(now) {
  frame = 0;
  if (drive?.to !== undefined) {
    const { from, to, startedAt, duration } = drive;
    const t = duration ? clamp((now - startedAt) / duration) : 1;
    window.scrollTo(0, from + (to - from) * ease(t));
    if (t === 1) drive = null;
  } else if (drive) {
    followWheel(now);
  }
  if (drive) requestPaint();
  paint();
}

// Follow wheel input at the same rate on 60 Hz and 120 Hz displays.
function followWheel(now) {
  const dt = Math.max(0, now - drive.frame);
  drive.frame = now;
  const delta = drive.target - scrollY;
  if (Math.abs(delta) > 1) {
    // A subpixel scrollBy can round to zero forever near the destination.
    const step = Math.max(1, Math.abs(delta) * (1 - Math.exp(-dt / motion.damping)));
    const limit = geometry.height * dt / 300;
    window.scrollBy(0, Math.sign(delta) * Math.min(step, limit));
  }
  if (drive.target === drive.end && Math.abs(delta) <= 1) {
    window.scrollTo(0, drive.end);
    arrival = { direction: drive.direction, last: drive.last, size: drive.size, since: now };
    drive = null;
  } else if (now - drive.last > motion.gestureGap) {
    settle(pendingDestination(geometry.height));
  }
}

// Ignore only the fading tail of a gesture that just reached a boundary.
// Reversing, accelerating again or maintaining pressure releases it.
function isMomentum(direction, size, now) {
  if (!arrival) return false;
  const continued = direction === arrival.direction && now - arrival.last < motion.gestureGap;
  const renewed = size > arrival.size * 1.35 + 2;
  // A decaying trackpad flick often repeats the same rounded delta for a
  // few frames. Measure sustained pressure since the last drop in speed.
  if (size < arrival.size * .88) {
    arrival.since = now;
    arrival.size = size;
  }
  const sustained = now - arrival.since > (size >= 6 ? 170 : 380);
  if (!continued || renewed || sustained) {
    arrival = null;
    return false;
  }
  arrival.last = now;
  return true;
}

function onWheel(event) {
  if (menuOpen || project || lightbox.open || reducedMotion.matches || event.defaultPrevented ||
    event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY) return;
  const inner = event.target.closest?.('.responsibilities');
  if (inner && (event.deltaY < 0 ? inner.scrollTop > 0 :
    inner.scrollTop + inner.clientHeight < inner.scrollHeight - 1)) return;

  const now = performance.now();
  const direction = Math.sign(event.deltaY);
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? geometry.height : 1;
  const size = Math.abs(event.deltaY) * unit;
  if (!event.cancelable) {
    beginNativeScroll();
    return;
  }
  if (isMomentum(direction, size, now)) {
    event.preventDefault();
    return;
  }

  const y = scrollY;
  const zone = geometry.transitions.find(([a, b]) =>
    direction > 0 ? y >= a && y < b : y > a && y <= b);
  // Leave the timeline and tall sections native until a delta would cross
  // their edge. Discard any excess so the first/last card stays in view.
  if (!zone) {
    const edge = direction > 0
      ? geometry.stops.find(stop => stop > y && stop <= y + size)
      : geometry.stops.findLast(stop => stop < y && stop >= y - size);
    cancelMotion();
    if (edge !== undefined) {
      event.preventDefault();
      settle(edge);
      arrival = { direction, size, last: now, since: now };
    }
    return;
  }

  event.preventDefault();
  if (drive?.direction !== direction || now - drive.last > motion.gestureGap) {
    const [a, b] = zone;
    const end = direction > 0 ? b : a;
    // An extra tick in the same direction should not restart a running settle.
    if (drive?.to === end) {
      arrival = { direction, size, last: now, since: now };
      return;
    }
    const fallback = pendingDestination(geometry.height) ?? (y - a < b - y ? a : b);
    cancelMotion();
    drive = {
      direction, frame: now, from: y, distance: 0,
      start: direction > 0 ? a : b, end, fallback
    };
  }
  drive.last = now;
  drive.size = size;
  drive.distance += size;
  const threshold = geometry.height * motion.resistance;
  const resistance = Math.max(0, threshold - Math.abs(drive.from - drive.start));
  const distance = Math.max(0, drive.distance - resistance);
  drive.target = drive.from + direction * Math.min(distance, Math.abs(drive.end - drive.from));
  requestPaint();
}

// Touch and keyboard keep their native scrolling. Settle after input and
// native inertia stop, only if the page actually stopped inside a transition.
function beginNativeScroll() {
  if (menuOpen || project || lightbox.open || reducedMotion.matches) return;
  if (nativeStart === null) {
    cancelMotion();
    nativeStart = scrollY;
  }
  scheduleNativeSettle();
}

function scheduleNativeSettle() {
  if (nativeStart === null || touching) return;

  clearTimeout(idleTimer);

  idleTimer = setTimeout(() => {
    const y = scrollY;

    const zone = geometry.transitions.find(
      ([a, b]) => y > a && y < b
    );

    nativeStart = null;

    if (!zone) return;

    const [a, b] = zone;
    const range = geometry.height * motion.snapRange;

    if (y - a <= range) {
      settle(a);
    } else if (b - y <= range) {
      settle(b);
    }
  }, motion.gestureGap);
}

// #region Bidirectional Timeline Scrolling

// Only enable horizontal input within the landscape timeline
function canPanTimeline() {
  return geometry &&
    !geometry.vertical &&
    geometry.distance > 0 &&
    !menuOpen &&
    !project &&
    !lightbox.open &&
    scrollY >= geometry.zoom &&
    scrollY <= geometry.zoom + geometry.travel;
}

// Map horizontal movement to the existing scroll position
// Restrict horizontal scrolling to the project timeline
function panTimeline(dx) {
  const { zoom, travel, distance } = geometry;

  const next = scrollY + dx * travel / distance;

  // Keep horizontal movement within timeline boundaries
  const clamped = Math.max(
    zoom,
    Math.min(zoom + travel, next)
  );

  cancelMotion();
  window.scrollTo(0, clamped);
}

// Handle trackpads, horizontal wheels and Shift + wheel
window.addEventListener('wheel', event => {
  if (
    !canPanTimeline() ||
    event.defaultPrevented ||
    !event.cancelable ||
    event.ctrlKey ||
    event.metaKey
  ) return;

  const {
    deltaMode,
    deltaX,
    deltaY,
    shiftKey
  } = event;

  // Use the dominant axis to avoid double scrolling
  const sideways = Math.abs(deltaX) > Math.abs(deltaY);

  if (!sideways && !shiftKey) return;

  const dx = sideways ? deltaX : deltaY;

  const unit = deltaMode === 1
    ? 16
    : deltaMode === 2
      ? geometry.width
      : 1;

  event.preventDefault();

  panTimeline(dx * unit);

}, { passive: false });

// #region Touch Gestures

let swipe = null;

// Record the initial touch position
projects.addEventListener('touchstart', event => {
  swipe = null;

  if (
    !canPanTimeline() ||
    event.touches.length !== 1
  ) return;

  const { clientX, clientY } = event.touches[0];

  swipe = {
    x: clientX,
    y: clientY,
    horizontal: false
  };

}, { passive: true });

// Lock each swipe to its initial direction
projects.addEventListener('touchmove', event => {
  if (
    !swipe ||
    !canPanTimeline() ||
    event.touches.length !== 1
  ) {
    swipe = null;
    return;
  }

  const { clientX, clientY } = event.touches[0];

  const dx = swipe.x - clientX;
  const dy = swipe.y - clientY;

  if (!swipe.horizontal) {
    // Ignore small movements to preserve normal taps
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) {
      return;
    }

    // Leave vertical gestures to native scrolling
    if (Math.abs(dy) >= Math.abs(dx)) {
      swipe = null;
      return;
    }

    swipe.horizontal = true;
  }

  if (event.cancelable) {
    event.preventDefault();
  }

  swipe.x = clientX;

  panTimeline(dx);

}, { passive: false });

// Reset gesture state
projects.addEventListener('touchend', () => {
  swipe = null;
});

projects.addEventListener('touchcancel', () => {
  swipe = null;
});

// #endregion
// #endregion

window.addEventListener('wheel', onWheel, { passive: false });
window.addEventListener('touchstart', () => {
  touching = true;
  beginNativeScroll();
}, { passive: true });
function endTouch(event) {
  touching = event.touches.length > 0;
  scheduleNativeSettle();
}
window.addEventListener('touchend', endTouch, { passive: true });
window.addEventListener('touchcancel', endTouch, { passive: true });
window.addEventListener('keydown', event => {
  if (!event.defaultPrevented && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ', 'Home', 'End'].includes(event.key)) {
    beginNativeScroll();
  }
});
window.addEventListener('scroll', () => {
  requestPaint();
  scheduleNativeSettle();
}, { passive: true });
// #endregion

// Remap before the browser paints a clamped scroll position. ResizeObserver
// also reports that same viewport resize, so skip its duplicate measurement.
window.addEventListener('resize', measure);
const observer = new ResizeObserver(entries => {
  if (entries.some(entry => entry.target === stage) &&
    stage.clientWidth === geometry.width && stage.clientHeight === geometry.height) return;
  measure();
});
// Observe layout changes across all project cards
[
  stage,
  timelineWindow,
  timeline,
  ...cards,
  experience,
  contact,
  cv
].forEach(el => observer.observe(el));
document.fonts.ready.then(measure);

// Parallax applies only to the photos, never the type or touch input.
const photos = all('.photos img');
function parallax(x, y) {
  photos.forEach((photo, i) => {
    const depth = [-12, 15, 5][i];
    photo.style.translate = `${depth * x}px ${depth * y}px`;
  });
}
window.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || reducedMotion.matches || menuOpen || scrollY > geometry.height * .1) return;
  parallax(2 * event.clientX / innerWidth - 1, 2 * event.clientY / innerHeight - 1);
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => parallax(0, 0));
reducedMotion.addEventListener('change', () => {
  cancelMotion();
  parallax(0, 0);
  measure();
});

// A menu can cover a project without altering its position or inner scroll.
function syncLayers() {
  if (menuOpen || project || lightbox.open) cancelMotion();
  document.body.classList.toggle('menu-open', menuOpen);
  document.body.classList.toggle('project-open', !!project);
  document.documentElement.classList.toggle('locked', menuOpen || !!project || lightbox.open);
  main.inert = menuOpen || !!project;
  panel.inert = menuOpen;
  menu.inert = !menuOpen;
  toggle.setAttribute('aria-expanded', String(menuOpen));
  toggle.setAttribute('aria-label', menuOpen ? 'Close menu' : 'Open menu');
}

function setMenu(open) {
  menuOpen = open;
  syncLayers();
  if (!open) beginNativeScroll();
  focus(open ? links[currentSection] : toggle);
}
toggle.addEventListener('click', () => setMenu(!menuOpen));

function goTo(top, smooth = true) {
  cancelMotion();
  if (smooth && !reducedMotion.matches) settle(top);
  else window.scrollTo(0, top);
}

function cardPosition(index) {
  const {
    zoom,
    centers,
    start,
    span,
    travel,
    distance
  } = geometry;

  // Center the selected card within the visible timeline
  const fraction = clamp(
    (centers[index] - start - span / 2) /
    (distance || 1)
  );

  return zoom + Math.round(fraction * travel);
}

// Reveal offscreen cards during keyboard navigation
timeline.addEventListener('focusin', event => {
  const card = event.target.closest('.project-card');

  if (!card || project || !card.matches(':focus-visible')) {
    return;
  }

  const { vertical, start, span } = geometry;

  const rect = (
    vertical ? card.parentElement : card
  ).getBoundingClientRect();

  const clipped = vertical
    ? rect.top < start || rect.bottom > start + span
    : rect.left < 0 || rect.right > span;

  if (
    clipped ||
    scrollY < geometry.zoom - 1 ||
    scrollY > geometry.zoom + geometry.travel + 1
  ) {
    goTo(cardPosition(cards.indexOf(card)), false);
  }
});

// Match keyboard navigation to the timeline orientation
timeline.addEventListener('keydown', event => {
  const forward = geometry.vertical
    ? 'ArrowDown'
    : 'ArrowRight';

  const backward = geometry.vertical
    ? 'ArrowUp'
    : 'ArrowLeft';

  if (![forward, backward, 'Home', 'End'].includes(event.key)) {
    return;
  }

  const index = cards.indexOf(document.activeElement);

  const next = {
    [forward]: index + 1,
    [backward]: index - 1,
    Home: 0,
    End: cards.length - 1
  }[event.key];

  if (cards[next]) {
    event.preventDefault();
    focus(cards[next]);
  }
});

// Tab can land on a control while its section is still scaled or translated.
// Reveal that section, retaining native focus scrolling inside a tall one.
for (const section of [experience, contact, cv]) {
  section.addEventListener('focusin', event => {
    if (event.target === section || !event.target.matches(':focus-visible')) return;
    const top = geometry[section.id];
    const bottom = top + section.offsetHeight - geometry.height;
    if (scrollY < top || scrollY > bottom) goTo(Math.max(top, Math.min(scrollY, bottom)), false);
  });
}

// The panel starts at the actual card bounds, moves left, then opens to the right.
// Reversing the same animation keeps the return path precise, even mid-transition.
function expandPanel(card, cover) {
  const from = card.getBoundingClientRect();
  const to = panel.getBoundingClientRect();
  const tile = card.querySelector('.cover').getBoundingClientRect();
  const image = cover.getBoundingClientRect();
  const dx = tile.left - from.left - (image.left - to.left);
  const dy = tile.top - from.top - (image.top - to.top);
  const imageStart = `translate(${dx}px, ${dy}px) scale(${tile.width / image.width}, ${tile.height / image.height})`;
  const clip = `inset(0 ${Math.max(0, to.width - from.width)}px ${Math.max(0, to.height - from.height)}px 0 round 19px)`;
  const timing = { duration: 520, easing: 'cubic-bezier(.32,.04,.22,1)' };
  const move = panel.animate([
    { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, clipPath: clip },
    { transform: 'translate(0, 0)', clipPath: clip, offset: .36 },
    { transform: 'translate(0, 0)', clipPath: 'inset(0 0 0 0 round 32px)' }
  ], timing);
  const resize = cover.animate([
    { transform: imageStart }, { transform: imageStart, offset: .36 }, { transform: 'none' }
  ], timing);
  return [move, resize];
}

function openProject(card, animate = true) {
  const article = document.getElementById(card.getAttribute('aria-controls'));
  const meta = article.querySelector('.project-meta');
  if (!meta.querySelector('.cover')) meta.prepend(card.querySelector('.cover').cloneNode(true));
  panel.setAttribute('aria-labelledby', article.querySelector('h2').id);
  article.hidden = panel.hidden = false;
  reader.scrollTop = 0;
  project = { card, article, animations: [] };
  syncLayers();
  if (animate && !reducedMotion.matches) project.animations = expandPanel(card, meta.querySelector('.cover'));
  focus($('.project-panel .close'));
}

function closeProject(instant = false) {
  if (!project) return;
  const { card, article, animations } = project;
  const [motion] = animations;
  function finish() {
    animations.forEach(animation => animation.cancel());
    panel.hidden = article.hidden = true;
    // Restore focus before re-enabling the timeline's keyboard reveal behavior.
    if (!instant && !menuOpen) {
      main.inert = false;
      focus(card);
    }
    project = null;
    syncLayers();
  }
  if (instant || reducedMotion.matches || !motion) {
    finish();
    return;
  }
  if (motion.playbackRate < 0) return;
  reader.scrollTop = 0;
  motion.onfinish = finish;
  animations.forEach(animation => animation.reverse());
  document.body.classList.remove('project-open');
}

function savePosition() {
  history.replaceState({ y: scrollY }, '');
}
cards.forEach(card => {
  card.addEventListener('click', () => {
    savePosition();
    history.pushState({ y: scrollY }, '', '#' + card.getAttribute('aria-controls'));
    openProject(card);
  });
});

function dismissProject() {
  history.replaceState({ y: scrollY }, '', '#projects');
  closeProject();
}
$('.project-panel .close').addEventListener('click', dismissProject);

// Full-size originals stay linked even when the lightbox is unavailable.
let galleryImage;
function viewImage(link) {
  galleryImage = link;
  const photo = $('#lightbox img');
  photo.src = link.href;
  photo.alt = $('#caption').textContent = link.querySelector('img').alt;
  if (!lightbox.open) lightbox.showModal();
  syncLayers();
}
reader.addEventListener('click', event => {
  const link = event.target.closest('.gallery a');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || !lightbox.showModal) return;
  event.preventDefault();
  viewImage(link);
});
lightbox.addEventListener('click', event => {
  if (event.target === lightbox || event.target.closest('.close')) lightbox.close();
});
lightbox.addEventListener('close', () => {
  syncLayers();
  focus(galleryImage);
});
lightbox.addEventListener('keydown', event => {
  const gallery = galleryImage.parentElement;
  if (event.key === 'ArrowRight') viewImage(galleryImage.nextElementSibling || gallery.firstElementChild);
  if (event.key === 'ArrowLeft') viewImage(galleryImage.previousElementSibling || gallery.lastElementChild);
});

// Jobs never reorder in the DOM. Their fixed grid slots are the return positions.
function selectJob(next) {
  selectedJob = next;
  for (const job of jobs) {
    const selected = job === next;
    job.inert = !!next && !selected;
    job.classList.toggle('selected', selected);
    job.querySelector('button').setAttribute('aria-expanded', String(selected));
    const details = job.querySelector('.responsibilities');
    details.inert = !selected;
    if (selected) details.scrollTop = 0;
  }
}

jobs.forEach(job => {
  const button = job.querySelector('button');
  button.addEventListener('click', () => {
    if (!selectedJob) {
      const top = experience.getBoundingClientRect().top;
      if (top > 1 || top < -1) goTo(geometry.experience);
    }
    selectJob(selectedJob ? null : job);
    focus(button);
  });
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || lightbox.open) return;
  if (menuOpen) setMenu(false);
  else if (project) dismissProject();
  else if (selectedJob) {
    focus(selectedJob.querySelector('button'));
    selectJob(null);
  }
});

// Keep old About and project bookmarks usable. Menu links use measured scroll targets.
function navigate(hash, savedY, smooth = false) {
  const card = cards.find(item => '#' + item.getAttribute('aria-controls') === hash);
  const section = [home, projects, experience, contact, cv].find(el => '#' + el.id === hash) || home;
  const top = section === projects ? geometry.zoom : section === home ? 0 : section.offsetTop;
  if (lightbox.open) lightbox.close();
  if (menuOpen) setMenu(false);
  closeProject(true);
  selectJob(null);
  if (card) {
    goTo(savedY ?? cardPosition(cards.indexOf(card)), false);
    paint();
    openProject(card);
  } else {
    goTo(savedY ?? top, smooth);
    if (!smooth || reducedMotion.matches) paint();
    focus(section);
  }
}

for (const link of [wordmark, ...links]) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    savePosition();
    history.pushState(null, '', link.hash);
    navigate(link.hash, undefined, !menuOpen);
  });
}

history.scrollRestoration = 'manual';
window.addEventListener('popstate', event => navigate(location.hash, event.state?.y));
measure();
if (location.hash) navigate(location.hash, history.state?.y);
