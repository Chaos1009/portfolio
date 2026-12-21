'use strict';

const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = n => Math.min(1, Math.max(0, n));
const ease = n => n * n * (3 - 2 * n);
const ramp = (n, start, end) => ease(clamp((n - start) / (end - start)));
const focus = el => el?.focus({ preventScroll: true });

const main = $('main');
const stage = $('.stage');
const home = $('#home');
const projects = $('#projects');
const timeline = $('.timeline');
const cards = all('.project-card');
const experience = $('#experience');
const jobs = all('.exp-card');
const contact = $('#contact');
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

// Measure the untransformed position so resize and reverse scrolling use the same target.
function inStage(element) {
  let x = 0, y = 0;
  for (let el = element; el && el !== stage; el = el.offsetParent) {
    x += el.offsetLeft + el.clientLeft;
    y += el.offsetTop + el.clientTop;
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight };
}

function measure() {
  const height = stage.clientHeight;
  const width = stage.clientWidth;
  const distance = Math.max(0, timeline.offsetWidth - width);
  const travel = Math.round(distance * 1.55);
  $('.journey').style.setProperty('--travel', travel + 'px');
  const previous = geometry;
  const pdf = $('.cv-wrapper').getBoundingClientRect();
  geometry = {
    width, height, distance, travel,
    target: inStage(cards[0].querySelector('.cover')),
    centers: cards.map(card => inStage(card).x + card.offsetWidth / 2),
    experience: experience.offsetTop, contact: contact.offsetTop, cv: cv.offsetTop,
    pdfTop: pdf.top + scrollY, pdfBottom: pdf.bottom + scrollY,
    controls: [wordmark, toggle].map(element => {
      const rect = element.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      return { element, y: rect.top + rect.height / 2, overPDF: x > pdf.left && x < pdf.right };
    })
  };

  for (const job of jobs) {
    job.style.setProperty('--rise', (jobs[0].offsetTop - job.offsetTop) + 'px');
  }
  if (previous && (width !== previous.width || height !== previous.height)) {
    // Keep the current scene in view on rotation, including behind open overlays.
    const y = window.scrollY;
    if (y < previous.height) {
      window.scrollTo(0, y / previous.height * height);
    } else if (y <= previous.height + previous.travel) {
      window.scrollTo(0, height + (y - previous.height) / (previous.travel || 1) * travel);
    } else {
      const section = ['cv', 'contact', 'experience'].find(key => y >= previous[key]) || 'experience';
      window.scrollTo(0, geometry[section] + (y - previous[section]));
    }
  }
  paint();
}

function paint() {
  frame = 0;
  const { height, width, travel, distance, target } = geometry;
  const y = Math.max(0, window.scrollY);
  const progress = clamp(y / height);
  const shrink = reducedMotion.matches ? Number(progress >= .5) : ease(progress);
  const browse = clamp((y - height) / (travel || 1));
  const release = ramp(y, geometry.experience - height, geometry.experience);
  const intoContact = ramp(y, geometry.contact - height, geometry.contact);
  const intoCV = ramp(y, geometry.cv - height, geometry.cv);
  const canyonAmount = ramp(shrink, .035, .74);

  canyon.style.opacity = canyonAmount;
  snow.style.opacity = release;
  lookout.style.opacity = intoContact * (1 - intoCV);
  landscape.style.setProperty('--wash', .54 - .03 * canyonAmount + .09 * release);

  // Controls use dark ink on the light wash and white over the dark PDF toolbar.
  for (const control of geometry.controls) {
    const line = y + control.y;
    control.element.classList.toggle('on-dark', control.overPDF &&
      line > geometry.pdfTop && line < Math.min(geometry.pdfTop + 56, geometry.pdfBottom));
  }

  // Crop to the cover's aspect ratio as Home shrinks, without stretching the photos.
  const endScale = Math.max(target.width / width, target.height / height);
  const scale = 1 + (endScale - 1) * shrink;
  const x = (target.x + (target.width - width * endScale) / 2) * shrink;
  const yOffset = (target.y + (target.height - height * endScale) / 2) * shrink;
  const cropX = (width - target.width / endScale) * shrink ** 3 / 2;
  const cropY = (height - target.height / endScale) * shrink ** 3 / 2;
  home.style.transform = `translate3d(${x}px, ${yOffset}px, 0) scale(${scale})`;
  home.style.clipPath = `inset(${cropY}px ${cropX}px round ${13 * shrink / scale}px)`;
  home.style.setProperty('--mini', ramp(shrink, 0, .16));
  home.style.opacity = 1 - ramp(shrink, .68, 1);
  home.inert = shrink >= .95;

  const offset = browse * distance;
  timeline.style.transform = `translate3d(${-offset}px, 0, 0)`;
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

function requestPaint() {
  if (!frame) frame = requestAnimationFrame(paint);
}

window.addEventListener('scroll', requestPaint, { passive: true });
window.addEventListener('resize', measure);
const observer = new ResizeObserver(measure);
[stage, timeline, experience, contact, cv].forEach(el => observer.observe(el));
document.fonts.ready.then(measure);
all('.photos img, .cover img').forEach(img => img.addEventListener('load', measure));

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
  parallax(0, 0);
  paint();
});

// A menu can cover a project without altering its position or inner scroll.
function syncLayers() {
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
  focus(open ? links[currentSection] : toggle);
}
toggle.addEventListener('click', () => setMenu(!menuOpen));

function goTo(top, smooth = true) {
  window.scrollTo({ top, behavior: smooth && !reducedMotion.matches ? 'smooth' : 'instant' });
}

function cardPosition(index) {
  const { height, centers, width, travel, distance } = geometry;
  const fraction = clamp((centers[index] - width / 2) / (distance || 1));
  return height + Math.round(fraction * travel);
}

// Native Tab navigation reveals offscreen cards. Arrow keys move between neighbors.
timeline.addEventListener('focusin', event => {
  const card = event.target.closest('.project-card');
  if (!card || project || !card.matches(':focus-visible')) return;
  const rect = card.getBoundingClientRect();
  if (rect.left < 0 || rect.right > geometry.width || scrollY < geometry.height - 1 ||
      scrollY > geometry.height + geometry.travel + 1) {
    goTo(cardPosition(cards.indexOf(card)), false);
  }
});
timeline.addEventListener('keydown', event => {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
  const index = cards.indexOf(document.activeElement);
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: cards.length - 1 }[event.key];
  if (cards[next]) {
    event.preventDefault();
    focus(cards[next]);
  }
});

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
  const top = section === projects ? geometry.height : section === home ? 0 : section.offsetTop;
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
