(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const root = document.documentElement;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (from, to, amount) => from + (to - from) * amount;
  const smoothBehavior = () => (reduceMotion.matches ? 'auto' : 'smooth');

  /* ---------------------------------- slider --------------------------------- */

  const initDeck = (slider) => {
    if (!slider || slider.dataset.deckReady === 'true') return;

    const viewport = slider.querySelector('[data-slider-viewport]');
    const track = slider.querySelector('[data-slider-track]');
    if (!viewport || !track) return;
    const slides = Array.from(track.children);
    if (slides.length < 2) return;

    slider.dataset.deckReady = 'true';

    const prevButton = slider.querySelector('[data-slider-prev]');
    const nextButton = slider.querySelector('[data-slider-next]');
    const dots = Array.from(slider.querySelectorAll('[data-slide-to]'));
    const status = slider.querySelector('[data-slider-status]');
    const rail = slider.querySelector('[data-slider-rail]');
    let current = 0;

    const slideLeft = (index) => slides[index].offsetLeft - viewport.offsetLeft;
    const maxScroll = () => Math.max(0, viewport.scrollWidth - viewport.clientWidth);

    const setCurrent = (index, announce) => {
      const next = clamp(index, 0, slides.length - 1);
      const changed = next !== current;
      current = next;
      dots.forEach((dot, i) => {
        const active = i === next;
        dot.classList.toggle('is-current', active);
        if (active) dot.setAttribute('aria-current', 'true');
        else dot.removeAttribute('aria-current');
      });
      slides.forEach((slide, i) => {
        if (i === next) {
          slide.removeAttribute('inert');
          slide.removeAttribute('aria-hidden');
        } else {
          slide.setAttribute('inert', '');
          slide.setAttribute('aria-hidden', 'true');
        }
      });
      if (prevButton) prevButton.disabled = next === 0;
      if (nextButton) nextButton.disabled = next === slides.length - 1;
      if (status) {
        const num = String(next + 1).padStart(2, '0');
        const total = String(slides.length).padStart(2, '0');
        status.setAttribute('aria-label', `Piece ${next + 1} of ${slides.length}`);
        status.innerHTML = `<span class="status-num">${num}</span><span class="status-sep">/</span><span class="status-total">${total}</span>`;
        if (changed && !reduceMotion.matches) {
          status.classList.remove('is-ticking');
          void status.offsetWidth;             // restart the tick animation
          status.classList.add('is-ticking');
        }
      }
    };

    const goTo = (index) => {
      const next = clamp(index, 0, slides.length - 1);
      viewport.scrollTo({ left: Math.min(slideLeft(next), maxScroll()), behavior: smoothBehavior() });
      setCurrent(next, true);
    };

    const paint = () => {
      const scrollable = maxScroll();
      if (rail) rail.style.setProperty('--rail', String(scrollable > 0 ? clamp(viewport.scrollLeft / scrollable, 0.08, 1) : 1));

      const centre = viewport.scrollLeft + viewport.clientWidth / 2;
      let nearest = 0;
      let nearestDistance = Infinity;
      slides.forEach((slide, index) => {
        const slideCentre = slide.offsetLeft - viewport.offsetLeft + slide.offsetWidth / 2;
        if (!reduceMotion.matches) {
          const d = clamp((slideCentre - centre) / Math.max(1, viewport.clientWidth), -1, 1);
          slide.style.setProperty('--d', d.toFixed(3));
          slide.style.setProperty('--ad', Math.abs(d).toFixed(3));
        }
        const distance = Math.abs(slide.offsetLeft - viewport.offsetLeft - viewport.scrollLeft);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = index;
        }
      });
      setCurrent(nearest, false);
    };

    let paintFrame = 0;
    const schedulePaint = () => {
      if (paintFrame) return;
      paintFrame = window.requestAnimationFrame(() => {
        paintFrame = 0;
        paint();
      });
    };

    viewport.addEventListener('scroll', schedulePaint, { passive: true });
    window.addEventListener('resize', schedulePaint, { passive: true });
    if (prevButton) prevButton.addEventListener('click', () => goTo(current - 1));
    if (nextButton) nextButton.addEventListener('click', () => goTo(current + 1));
    dots.forEach((dot, index) => dot.addEventListener('click', () => goTo(index)));

    slider.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goTo(current - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goTo(current + 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        goTo(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        goTo(slides.length - 1);
      }
    });

    let dragging = false;
    let dragStartX = 0;
    let dragStartScroll = 0;
    let dragMoved = 0;
    let lastSampleX = 0;
    let lastSampleT = 0;
    let releaseVelocity = 0;      // px/ms, positive = flick back towards the start

    viewport.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      dragging = true;
      dragMoved = 0;
      dragStartX = event.clientX;
      dragStartScroll = viewport.scrollLeft;
      lastSampleX = event.clientX;
      lastSampleT = event.timeStamp || performance.now();
      releaseVelocity = 0;
      viewport.style.scrollSnapType = 'none';
      viewport.style.cursor = 'grabbing';
      viewport.classList.add('is-dragging');
      slider.style.transition = 'none';
      viewport.setPointerCapture(event.pointerId);
    });

    viewport.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const delta = event.clientX - dragStartX;
      dragMoved = Math.max(dragMoved, Math.abs(delta));

      const now = event.timeStamp || performance.now();
      const dt = now - lastSampleT;
      if (dt > 0) {
        // weight recent movement more; ignore slow drift so a pause releases to zero
        releaseVelocity = lerp(releaseVelocity, (event.clientX - lastSampleX) / dt, 0.6);
        lastSampleX = event.clientX;
        lastSampleT = now;
      }

      // Direct manipulation: 1:1 while inside the bounds, damped past the ends
      const limit = maxScroll();
      const wanted = dragStartScroll - delta;
      const clamped = clamp(wanted, 0, limit);
      const overshoot = wanted - clamped;
      viewport.scrollLeft = clamped;
      if (!reduceMotion.matches) {
        track.style.transform = overshoot ? `translate3d(${(overshoot * 0.32).toFixed(1)}px, 0, 0)` : '';
        slider.style.setProperty('--drag-tilt', `${clamp(-delta / 90, -2.2, 2.2).toFixed(2)}deg`);
      }
    });

    const restoreSnap = () => {
      viewport.style.scrollSnapType = '';
      viewport.style.cursor = '';
      viewport.classList.remove('is-dragging');
      slider.style.transition = '';
      slider.style.setProperty('--drag-tilt', '0deg');
      track.style.transform = '';
    };

    const endDrag = (event) => {
      if (!dragging) {
        restoreSnap();   // a lost pointer must never leave snapping switched off
        return;
      }
      dragging = false;
      restoreSnap();
      if (event && event.pointerId != null && viewport.hasPointerCapture(event.pointerId)) {
        viewport.releasePointerCapture(event.pointerId);
      }
      if (dragMoved > 6) {
        let target = current;
        const flick = Math.abs(releaseVelocity) > 0.32;   // ~320px/s reads as intent
        if (flick) {
          target = clamp(current + (releaseVelocity < 0 ? 1 : -1), 0, slides.length - 1);
        } else {
          let nearest = 0;
          let nearestDistance = Infinity;
          slides.forEach((slide, index) => {
            const distance = Math.abs(slideLeft(index) - viewport.scrollLeft);
            if (distance < nearestDistance) {
              nearestDistance = distance;
              nearest = index;
            }
          });
          target = nearest;
        }
        // snap first, then move on the next frame: otherwise the browser cancels our scroll
        window.requestAnimationFrame(() => goTo(target));
        releaseVelocity = 0;
      }
    };

    let wheelTimer = 0;
    let wheelTarget = null;
    viewport.addEventListener('wheel', (event) => {
      const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : (event.shiftKey ? event.deltaY : 0);
      if (Math.abs(raw) < 4) return;
      event.preventDefault();
      const direction = raw > 0 ? 1 : -1;
      const from = wheelTarget === null ? current : wheelTarget;
      wheelTarget = clamp(from + direction, 0, slides.length - 1);
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        if (wheelTarget !== null) goTo(wheelTarget);
        wheelTarget = null;
      }, 90);
    }, { passive: false });

    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);
    viewport.addEventListener('lostpointercapture', endDrag);
    window.addEventListener('blur', () => { dragging = false; restoreSnap(); });

    // Snap watchdog: if the track settles between slides (snap disabled, resize, iOS momentum),
    // settle it onto the nearest slide instead of leaving it parked mid-way.
    let settleTimer = 0;
    const settleCheck = () => {
      if (dragging) return;
      const limit = maxScroll();
      if (viewport.scrollLeft <= 1 || viewport.scrollLeft >= limit - 1) return;
      const nearest = slides.reduce((best, _slide, index) => (
        Math.abs(slideLeft(index) - viewport.scrollLeft) < Math.abs(slideLeft(best) - viewport.scrollLeft) ? index : best
      ), 0);
      if (Math.abs(slideLeft(nearest) - viewport.scrollLeft) > 3) goTo(nearest);
    };
    viewport.addEventListener('scroll', () => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(settleCheck, 220);
    }, { passive: true });
    viewport.addEventListener('click', (event) => {
      if (dragMoved > 8) {
        event.preventDefault();
        event.stopPropagation();
      }
      dragMoved = 0;
    }, true);

    setCurrent(0, false);
    slider.setAttribute('data-slider-ready', '');
    schedulePaint();
  };

  /* ------------------------- scroll depth (single loop) ---------------------- */

  const depth = {
    nodes: new Set(),
    active: new Set(),
    frame: 0,
    lastY: window.scrollY,
    motion: 0,
    observer: null,
  };

  const depthStep = () => {
    depth.frame = 0;
    const y = window.scrollY;
    const viewportHeight = window.innerHeight || 1;

    document.querySelectorAll('.scroll-progress span').forEach((bar) => {
      const scroller = bar.ownerDocument.documentElement;
      const scrollable = scroller.scrollHeight - viewportHeight;
      bar.style.setProperty('--scroll-progress', String(scrollable > 0 ? clamp(y / scrollable, 0, 1) : 0));
    });

    depth.motion = lerp(depth.motion, clamp((y - depth.lastY) / 46, -1, 1), 0.2);
    depth.lastY = y;
    root.style.setProperty('--motion', depth.motion.toFixed(3));

    depth.active.forEach((node) => {
      const box = node.getBoundingClientRect();
      const centre = box.top + box.height / 2;
      node.style.setProperty('--p', clamp((viewportHeight / 2 - centre) / viewportHeight, -1, 1).toFixed(3));
    });

    if (Math.abs(depth.motion) > 0.004) depth.frame = window.requestAnimationFrame(depthStep);
  };

  const kickDepth = () => {
    if (!depth.frame) depth.frame = window.requestAnimationFrame(depthStep);
  };

  const registerDepth = (scope) => {
    if (reduceMotion.matches) return;
    const nodes = scope.querySelectorAll('[data-depth]');
    if (!nodes.length) return;

    if (!depth.observer && 'IntersectionObserver' in window) {
      depth.observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) depth.active.add(entry.target);
          else depth.active.delete(entry.target);
        });
        kickDepth();
      }, { rootMargin: '15% 0px 15% 0px', threshold: 0 });
    }

    nodes.forEach((node) => {
      if (node.dataset.depthReady === 'true') return;
      node.dataset.depthReady = 'true';
      const strength = node.getAttribute('data-depth-strength');
      if (strength) node.style.setProperty('--depth-strength', strength);
      depth.nodes.add(node);
      if (depth.observer) depth.observer.observe(node);
      else depth.active.add(node);
    });

    kickDepth();
  };

  /* ------------------------------- pointer tilt ------------------------------ */

  const initTilt = (scope) => {
    if (reduceMotion.matches || !finePointer.matches) return;
    scope.querySelectorAll('[data-tilt]').forEach((element) => {
      if (element.dataset.tiltReady === 'true') return;
      element.dataset.tiltReady = 'true';

      let targetX = 0;
      let targetY = 0;
      let valueX = 0;
      let valueY = 0;
      let frame = 0;

      const settle = () => {
        frame = 0;
        valueX = lerp(valueX, targetX, 0.22);
        valueY = lerp(valueY, targetY, 0.22);
        element.style.setProperty('--tilt-x', `${valueX.toFixed(2)}deg`);
        element.style.setProperty('--tilt-y', `${valueY.toFixed(2)}deg`);
        if (Math.abs(valueX - targetX) > 0.02 || Math.abs(valueY - targetY) > 0.02) {
          frame = window.requestAnimationFrame(settle);
        }
      };

      element.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'touch') return;
        const box = element.getBoundingClientRect();
        targetX = clamp(-((event.clientY - box.top) / box.height - 0.5) * 7, -3.5, 3.5);
        targetY = clamp(((event.clientX - box.left) / box.width - 0.5) * 7, -3.5, 3.5);
        if (!frame) frame = window.requestAnimationFrame(settle);
      }, { passive: true });

      element.addEventListener('pointerleave', () => {
        targetX = 0;
        targetY = 0;
        if (!frame) frame = window.requestAnimationFrame(settle);
      }, { passive: true });
    });
  };

  /* --------------------------- reveal + cart wiring -------------------------- */

  const initReveal = (scope) => {
    if (reduceMotion.matches || !('IntersectionObserver' in window)) return;
    const cards = scope.querySelectorAll('[data-reveal]:not([data-reveal-ready])');
    if (!cards.length) return;
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-inview');
        currentObserver.unobserve(entry.target);
      });
    }, { threshold: 0.18, rootMargin: '0px 0px -4% 0px' });
    cards.forEach((card, index) => {
      card.dataset.revealReady = 'true';
      card.style.setProperty('--reveal-delay', `${[0, 45, 75][index] ?? 75}ms`);
      observer.observe(card);
    });
  };

  const refreshCartCount = async () => {
    const counters = document.querySelectorAll('[data-cart-count]');
    if (!counters.length) return;
    try {
      const response = await fetch('/cart.js', { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const cart = await response.json();
      counters.forEach((counter) => {
        counter.textContent = String(cart.item_count);
        counter.toggleAttribute('hidden', cart.item_count === 0);
      });
    } catch (error) {
      /* Cart count is cosmetic; a failure must not break the page. */
    }
  };

  const initCart = (scope) => {
    scope.querySelectorAll('[data-add-to-cart]').forEach((button) => {
      if (button.dataset.cartReady === 'true') return;
      button.dataset.cartReady = 'true';
      button.addEventListener('click', async (event) => {
        event.preventDefault();
        const variantId = button.getAttribute('data-add-to-cart');
        if (!variantId) return;
        const label = button.textContent;
        button.disabled = true;
        button.textContent = 'Adding…';
        try {
          const response = await fetch('/cart/add.js', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ items: [{ id: Number(variantId), quantity: 1 }] }),
          });
          if (!response.ok) throw new Error('add failed');
          button.textContent = 'Added';
          await refreshCartCount();
          document.dispatchEvent(new CustomEvent('studio:cart:added'));
        } catch (error) {
          button.textContent = 'Try again';
        } finally {
          window.setTimeout(() => {
            button.disabled = false;
            button.textContent = label;
          }, 1600);
        }
      });
    });
  };

  /* --------------------------------- bootstrap ------------------------------- */

  const initAll = (scope) => {
    scope.querySelectorAll('[data-slider]').forEach(initDeck);
    registerDepth(scope);
    initTilt(scope);
    initReveal(scope);
    initCart(scope);
  };

  const start = () => {
    initAll(document);
    refreshCartCount();
    window.addEventListener('scroll', kickDepth, { passive: true });
    window.addEventListener('resize', () => {
      kickDepth();
      document.querySelectorAll('[data-slider][data-deck-ready="true"]').forEach((slider) => {
        const viewport = slider.querySelector('[data-slider-viewport]');
        if (viewport) viewport.dispatchEvent(new Event('scroll'));
      });
    }, { passive: true });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  /* Theme editor: sections reload without a full page refresh. */
  document.addEventListener('shopify:section:load', (event) => initAll(event.target));
  document.addEventListener('shopify:section:select', (event) => initAll(event.target));
  document.addEventListener('studio:refresh-cart', refreshCartCount);

  /* ------------------------------- the alley -------------------------------- */
  const alley = document.querySelector('[data-alley]');
  if (alley && !document.documentElement.classList.contains('alley-skip')) {
    document.documentElement.classList.add('alley-locked');
    const html = document.documentElement;
    const enterButton = alley.querySelector('[data-alley-enter]');
    const finish = () => {
      // only ever complete a reveal that is actually in flight — never fire on page load
      if (!alley.classList.contains('is-opening') && !alley.classList.contains('is-open')) return;
      if (alley.classList.contains('is-closed')) return;
      try { sessionStorage.setItem('darkAlleyEntered', '1'); } catch (e) {}
      html.classList.remove('alley-locked');
      alley.classList.add('is-closed');
      alley.style.visibility = 'hidden';
      plateEls.forEach((el) => { el.style.filter = ''; });
      zoomEls.forEach((el) => { el.style.transform = ''; el.style.transformOrigin = ''; el.style.filter = ''; });
      alley.style.transform = '';
      if (streaks) streaks.style.opacity = '0';
      if (iris) iris.style.opacity = '0';
      if (burst) { burst.style.opacity = '0'; burst.style.transform = ''; }
      if (flash && !handingOver) flash.style.opacity = '0';
      if (edgeEl) { edgeEl.style.transform = ''; edgeEl.style.transformOrigin = ''; edgeEl.style.opacity = '0'; }
      const plateReset = alley.querySelector('[data-alley-plate]');
      if (plateReset) {
        plateReset.getAnimations().forEach((a) => a.cancel());
        plateReset.style.transform = '';
        plateReset.style.transformOrigin = '';
        plateReset.style.filter = '';
        plateReset.style.willChange = '';
      }
      zoomEls.forEach((el) => { el.style.opacity = ''; el.style.willChange = ''; });
      const vtx = alley.querySelector('.alley-vortex');
      if (vtx) vtx.style.opacity = '0';
      // the fallen brick and its cavity belong to the alley, not to the store
      if (brickEl) brickEl.style.display = 'none';
      if (holeEl) holeEl.style.display = 'none';
      const heading = document.querySelector('h1');
      if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
    };
    const brickEl = alley.querySelector('[data-alley-brick]');
    const holeEl = alley.querySelector('[data-alley-hole]');
    const hotspotEl = alley.querySelector('.alley-hotspot');
    const streaks = alley.querySelector('[data-alley-streaks]');
    const iris = alley.querySelector('.alley-iris');
    const plateEls = [alley.querySelector('picture'), alley.querySelector('.alley-video'), alley.querySelector('.alley-fx')].filter(Boolean);
    const zoomEls = [alley.querySelector('.alley-photo'), alley.querySelector('.alley-video')].filter(Boolean);

    const revealDoor = () => {
      alley.classList.add('is-open');
      // the door rising is what reveals the store; finish when it lands (timeout = safety net)
      const door = alley.querySelector('.alley-door');
      const cutoff = reduceMotion.matches ? 320 : 1000;
      if (door) {
        door.addEventListener('transitionend', finish, { once: true });
        door.addEventListener('transitioncancel', finish, { once: true });
      }
      window.setTimeout(finish, cutoff);
    };

    // The pale pair's centre, in plate pixels. The hotspot sits where it is comfortable to
    // hit; the pair's mass does not, and at 7x that gap is a third of the frame.
    const PAIR_X = 0.252, PAIR_Y = 0.585;
    const pairPointIn = (plateEl, hotspotEl) => {
      const box = plateEl.getBoundingClientRect();
      const photoEl = alley.querySelector('.alley-photo');
      // The hotspot element is the authority on where the brick is on screen. The photo-fraction
      // path below only knows the image's own aspect, and on a portrait phone the landscape plate
      // is cover-cropped, so PAIR_X/PAIR_Y lands outside the plate (a pivot at x = -179px made the
      // whirl spin about a point that is not on the photograph, and the frame went black).
      if (hotspotEl) {
        const hb = hotspotEl.getBoundingClientRect();
        const hx = hb.left + hb.width / 2 - box.left;
        const hy = hb.top + hb.height / 2 - box.top;
        if (hb.width > 8 && hb.height > 8 &&
            hx > 0 && hx < box.width && hy > 0 && hy < box.height) {
          return { x: hx, y: hy, w: box.width, h: box.height };
        }
      }
      const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
      if (photoEl && photoEl.naturalWidth) {
        const drift = parseFloat(getComputedStyle(photoEl).scale) || 1;
        const cover = Math.max(box.width / photoEl.naturalWidth, box.height / photoEl.naturalHeight) * drift;
        const cw = photoEl.naturalWidth * cover;
        const ch = photoEl.naturalHeight * cover;
        return {
          x: clamp((box.width - cw) / 2 + PAIR_X * cw, box.width * 0.05, box.width * 0.95),
          y: clamp((box.height - ch) / 2 + PAIR_Y * ch, box.height * 0.05, box.height * 0.95),
          w: box.width, h: box.height
        };
      }
      const hb = hotspotEl.getBoundingClientRect();
      return { x: hb.left + hb.width / 2 - box.left, y: hb.top + hb.height / 2 - box.top,
               w: box.width, h: box.height };
    };

    const flash = document.querySelector('[data-alley-flash]');
    const burst = alley.querySelector('[data-alley-burst]');
    const vortexEl = alley.querySelector('.alley-vortex');
    const edgeEl = alley.querySelector('[data-alley-edgeblur]');
    const dustEl = alley.querySelector('[data-alley-dust]');

    // Tap -> one white hit -> the plate whirls half a turn while over-exposing itself -> white -> store.
    // Only the photograph moves, and the only light is solid white; no layer is ever composited on top.
    // Named for what it is: a boolean. Shadowing the module-level MediaQueryList here is what
    // made an old `reduceMotion.matches` check read `undefined` and never fire.
    const prefersReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Brick dust thrown up where the tap lands. The container is a sibling of the plate, so the
    // specks fly in screen space while the photograph whirls behind them — parented to the plate
    // they would spin with it and read as texture on the brick, not as matter coming off it.
    const puffDust = () => {
      const layer = alley.querySelector('[data-alley-dust]');
      if (!layer || !hotspotEl) return;
      const ar = alley.getBoundingClientRect();
      const hr = hotspotEl.getBoundingClientRect();
      if (!ar.width || !hr.width) return;
      const ox = hr.left + hr.width / 2 - ar.left;
      const oy = hr.top + hr.height * 0.56 - ar.top;
      const track = (el, frames, opts) => {
        layer.appendChild(el);
        el.animate(frames, opts).finished.then(() => el.remove()).catch(() => el.remove());
      };
      // The haze carries the puff at phone size; the grit only sells it when you look closely.
      const haze = document.createElement('i');
      haze.className = 'dust-haze';
      haze.style.left = ox + 'px'; haze.style.top = oy + 'px';
      track(haze, [
        { transform: 'translate(-50%,-50%) scale(.45)', opacity: 0 },
        { transform: 'translate(-50%,-54%) scale(1.05)', opacity: prefersReduce ? .34 : .5, offset: .3 },
        { transform: 'translate(-50%,-62%) scale(1.85)', opacity: 0 }
      ], { duration: prefersReduce ? 380 : 560, easing: 'cubic-bezier(.2,.6,.35,1)', fill: 'forwards' });

      const core = document.createElement('i');
      core.className = 'dust-core';
      core.style.left = ox + 'px'; core.style.top = oy + 'px';
      track(core, [
        { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
        { transform: 'translate(-50%,-52%) scale(1)', opacity: .45, offset: .24 },
        { transform: 'translate(-50%,-58%) scale(1.5)', opacity: 0 }
      ], { duration: prefersReduce ? 300 : 400, easing: 'cubic-bezier(.25,.6,.4,1)', fill: 'forwards' });

      // Grit: small, fast, opaque at its peak. Slow big circles read as bokeh.
      const count = prefersReduce ? 9 : 26;
      for (let i = 0; i < count; i++) {
        const grit = document.createElement('i');
        grit.className = Math.random() < .45 ? 'dust-grit dust-grit-dark' : 'dust-grit';
        const size = 2 + Math.random() * 4.2;
        grit.style.width = size.toFixed(1) + 'px';
        grit.style.height = size.toFixed(1) + 'px';
        grit.style.left = (ox + (Math.random() - .5) * 34).toFixed(1) + 'px';
        grit.style.top = (oy + (Math.random() - .5) * 22).toFixed(1) + 'px';
        const ang = Math.random() * Math.PI * 2;
        const dist = 34 + Math.random() * 106;
        const dx = Math.cos(ang) * dist;
        const dy = Math.sin(ang) * dist * 0.55 + 22 + Math.random() * 46;   // gravity pulls down
        track(grit, [
          { transform: 'translate(0,0) scale(.6)', opacity: 0 },
          { transform: `translate(${(dx * .4).toFixed(1)}px,${(dy * .3).toFixed(1)}px) scale(1)`, opacity: 1, offset: .12 },
          { transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(1.5)`, opacity: 0 }
        ], {
          duration: 230 + Math.random() * 170,
          easing: 'cubic-bezier(.15,.75,.4,1)',
          fill: 'forwards'
        });
      }
    };

    const suck = () => {
      if (!hotspotEl) { window.requestAnimationFrame(revealDoor); return; }
      const plateEl = alley.querySelector('[data-alley-plate]') || alley;
      const flashEl = document.querySelector('[data-alley-flash]');

      if (pressAnim) { pressAnim.cancel(); pressAnim = null; }
      // clear any press/spring transform BEFORE measuring, or the box comes back scaled
      {
        const pl = alley.querySelector('[data-alley-plate]');
        if (pl) { pl.getAnimations().forEach((a) => a.cancel()); pl.style.transform = ''; }
      }
      alley.classList.add('is-sucking');
      hotspotEl.style.opacity = '0';
      if (streaks) streaks.style.opacity = '0';
      if (iris) iris.style.opacity = '0';
      if (burst) burst.style.opacity = '0';

      let handedOver = false;
      // fires the handover once, whichever of promise or wall clock gets there first
      const runOnce = (fn) => {
        let fired = false;
        return () => { if (fired) return; fired = true; fn(); };
      };
      const handover = () => {
        if (handedOver) return;
        handedOver = true;
        handingOver = true;
        alley.classList.add('is-open');
        finish();
        if (flashEl) {
          flashEl.animate([{ opacity: 1 }, { opacity: 0 }],
            { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
        }
        plateEl.getAnimations().forEach((a) => a.cancel());

        // Carry the spin's momentum into the store, so it reads as an arrival rather than a cut.
        // Any transform on main re-parents fixed children (AGY's warning), so only run it when
        // the only fixed things inside main are the alley and the flash, both already leaving.
        const mainEl = document.querySelector('#MainContent') || document.querySelector('main');
        if (mainEl && window.__momentum === true && mainCanTransform(mainEl)) {   // opt-in until judged on the real store
          const box = mainEl.getBoundingClientRect();
          // rotate about the centre of what you can actually see, not about the middle of a
          // 4500px document — that would swing the top of the page sideways by ~230px
          const midY = Math.round(window.scrollY + window.innerHeight / 2 - box.top);
          mainEl.style.transformOrigin = `50% ${midY}px`;
          mainEl.animate([
            { transform: 'rotate(6deg) scale(.94)' },
            { transform: 'none' }
          ], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' }).finished
            .then(() => { mainEl.style.transformOrigin = ''; })
            .catch(() => { mainEl.style.transformOrigin = ''; });
        }
      };

      // Reduced motion shortens the turn, it does not delete it: a 380ms partial whirl still
      // answers the tap. Deleting the motion outright made the entrance read as a plain cut
      // to anyone with Reduce Motion switched on, which is most iPhones with it enabled.
      // Tightened to 700ms: the same 180 degrees in less time makes the turn snap rather than
      // ease, and the blow-out lands sooner without changing its shape.
      const SPIN_MS = prefersReduce ? 340 : 700;
      const ZOOM_TO = prefersReduce ? 2.6 : 7.0;
      const BASE_SCALE = 1.12;
      const SPIN_DEG = prefersReduce ? 96 : 180;

      const plateBox = plateEl.getBoundingClientRect();
      const W = plateBox.width;
      const H = plateBox.height;
      const pairPoint = () => pairPointIn(plateEl, hotspotEl);

      const focus = pairPoint();
      const px = focus.x, py = focus.y;
      const dx = W / 2 - px;
      const dy = H / 2 - py;

      // Exact scale floor for a rotation about (px,py) with translation (tx,ty): every viewport
      // corner's preimage must stay inside the plate. |cos|+|sin|*aspect only holds when the
      // rotation is about the plate's own centre, which is not where this one pivots.
      // The distance to the plate edge is floored: when the solved pivot sits on an edge, the
      // exact solution demands a ~1e7 zoom, the plate leaves the frame and the whirl renders as
      // one dark pixel. A bounded zoom keeps the turn visible.
      const EDGE = 16;
      // The ceiling guards the pathological case (a pivot solved onto the plate edge once
      // demanded a ~1e7 zoom), but it must never sit below what full-frame coverage needs.
      // Measured need across both timelines is ~4.3x, so the floor of 6.5 keeps a shortened
      // spin (low ZOOM_TO) from sliding the plate off the frame in its back half.
      const MAX_SCALE = Math.max(ZOOM_TO * 1.35, 6.5);
      const minScale = (deg, tx, ty) => {
        const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        let m = 0;
        for (const [X, Y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
          const ax = X - px - tx, ay = Y - py - ty;
          const A = c * ax - s * ay, B = s * ax + c * ay;
          m = Math.max(m,
            A > 0 ? A / Math.max(W - px, EDGE) : -A / Math.max(px, EDGE),
            B > 0 ? B / Math.max(H - py, EDGE) : -B / Math.max(py, EDGE));
        }
        return Math.min(m, MAX_SCALE);
      };

      plateEl.style.transformOrigin = `${(px / W) * 100}% ${(py / H) * 100}%`;

      const STEPS = 36;
      // The turn starts with a press: the plate compresses ~2% for the first tenth of the
      // clock, then whips. Without it the rotation begins from a standing start and reads as
      // a slideshow transition rather than something you pushed.
      const PRESS = 0.10;
      const frames = [];
      let prevScale = 0;
      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        if (u < PRESS) {
          const p = u / PRESS;
          const sc = BASE_SCALE * (1 - 0.022 * Math.sin(Math.PI * p));
          frames.push({
            transform: `translate3d(0px, 0px, 0) rotate(0deg) scale(${sc.toFixed(4)})`,
            offset: u
          });
          prevScale = 0;                       // the press is allowed to come back out
          continue;
        }
        const v = (u - PRESS) / (1 - PRESS);
        // steady 80 deg/s at the start, whipping to ~320 deg/s by the end: the hit causes the motion
        const deg = -SPIN_DEG * (0.4 * v + 0.6 * v * v);
        const travel = 1 - Math.pow(1 - v, 2);        // 75% of the way to centre by the midpoint
        const tx = dx * travel, ty = dy * travel;
        let sc = Math.max(BASE_SCALE * Math.pow(ZOOM_TO, v), minScale(deg, tx, ty) * 1.03);
        sc = Math.max(sc, prevScale);                  // monotone: never a pull-back stutter
        prevScale = sc;
        frames.push({
          transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) ` +
                     `rotate(${deg.toFixed(2)}deg) scale(${sc.toFixed(4)})`,
          offset: u
        });
      }

      // Light, on the same clock as the motion, so the hit and the movement are one event.
      // The offsets are fractions of SPIN_MS and clamped: with a shortened timeline the later
      // marks (830ms) exceed 1 and animate() rejects the whole keyframe list with "offsets must
      // be monotonically non-decreasing", which strands the page mid-suck with no motion at all.
      const ms = (t) => Math.min(1, t / SPIN_MS);
      // Anything thrown by the animation API here would leave the visitor on a dead plate, so
      // a failure falls straight through to the handover instead of stranding them.
      try {
      if (flashEl) {
        flashEl.animate([
          { opacity: .85, offset: 0 },
          { opacity: .85, offset: ms(16) },
          { opacity: 0,   offset: ms(100) },
          { opacity: 0,   offset: ms(130) },
          { opacity: .6,  offset: ms(132) },
          { opacity: .6,  offset: ms(148) },
          { opacity: 0,   offset: ms(220) },
          { opacity: 0,   offset: ms(830) },
          { opacity: 1,   offset: 1 }
        ], { duration: SPIN_MS, easing: 'linear', fill: 'forwards' });
      }

      // The blow-out is the photograph's own pixels clipping, brightest first. The pale pair is
      // the brightest thing and it is dead centre, so the white spreads out from the target.
      // The ramp finishes early (offset .93) and holds, so the frame is already solid white
      // before the handover rather than still climbing as the store appears.
      const spin = plateEl.animate(frames, { duration: SPIN_MS, easing: 'linear', fill: 'forwards' });
      puffDust();   // the dust leaves the brick as the press starts, not after the turn
      plateEl.animate([
        { filter: 'brightness(1)', offset: 0 },
        { filter: 'brightness(1)', offset: PRESS, easing: 'cubic-bezier(.45,0,.85,1)' },
        { filter: 'brightness(3.1)', offset: .72, easing: 'cubic-bezier(.3,0,1,1)' },
        { filter: 'brightness(6.5)', offset: .93 },
        { filter: 'brightness(6.5)', offset: 1 }
      ], { duration: SPIN_MS, fill: 'forwards' });

      {
        const fire = runOnce(handover);
        // A beat of solid white before the store appears, so the cut happens inside the flash
        // rather than on its rising edge.
        const hold = prefersReduce ? 40 : 70;
        spin.finished.then(() => window.setTimeout(fire, hold)).catch(() => {});
        window.setTimeout(fire, SPIN_MS + hold + 60);   // backstop, same reason
      }
      } catch (err) {
        // Silent fallbacks hide exactly the class of failure that reads as "the button did
        // nothing", so keep the reason visible in the console while still letting them in.
        if (window.console) console.warn('[alley] entrance animation failed, handing over', err);
        handover();
        return;
      }
    };

    let mainSafeCache = null;
    const mainCanTransform = (mainEl) => {
      if (mainSafeCache === null) {
        mainSafeCache = !Array.prototype.some.call(mainEl.querySelectorAll('*'), (el) => {
          const pos = getComputedStyle(el).position;
          if (pos !== 'fixed' && pos !== 'sticky') return false;
          return !el.closest('[data-alley]') && !el.hasAttribute('data-alley-flash');
        });
      }
      return mainSafeCache;
    };
    const primeMainCheck = () => {
      const m = document.querySelector('#MainContent') || document.querySelector('main');
      if (m) mainCanTransform(m);
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(primeMainCheck, { timeout: 2500 });
    else window.setTimeout(primeMainCheck, 1200);

    let openAt = 0;
    let handingOver = false;
    const enter = () => {
      if (alley.classList.contains('is-opening') || alley.classList.contains('is-open')) return;
      openAt = performance.now();
      alley.classList.add('is-opening');
      handingOver = false;
      if (flash) { flash.getAnimations().forEach((a) => a.cancel()); flash.style.opacity = '0'; }
      suck();
    };
    // Looping plate: reveal it only once frames are actually flowing
    const video = alley.querySelector('[data-alley-video]');
    if (video) {
      const show = () => video.classList.add('is-playing');
      if (video.readyState >= 3) show();
      else video.addEventListener('canplay', show, { once: true });
      video.play().catch(() => {});
    }

    // Map image-space percentages onto the rendered viewport box under object-fit: cover
    const photo = alley.querySelector('.alley-photo');
    const hotspot = alley.querySelector('.alley-hotspot');
    const fxBrick = alley.querySelector('[data-fx-role="brick"], .fx-brick');
    const fxNeon = alley.querySelector('[data-fx-role="neon"], .fx-neon');

    const getBrickBox = () => {
      if (!photo || !photo.naturalWidth) return null;
      const styles = getComputedStyle(alley);
      const cw = alley.clientWidth, ch = alley.clientHeight;
      const nw = photo.naturalWidth, nh = photo.naturalHeight;
      const scale = Math.max(cw / nw, ch / nh);
      const dw = nw * scale, dh = nh * scale;
      const posParts = getComputedStyle(photo).objectPosition.split(/\s+/);
      const oxFrac = (parseFloat(posParts[0]) || 50) / 100;
      const oyFrac = (parseFloat(posParts[1]) || 50) / 100;
      const ox = (cw - dw) * oxFrac;
      const oy = (ch - dh) * oyFrac;
      const portrait = nh > nw;

      if (portrait) {
        const mx = parseFloat(styles.getPropertyValue('--hotspot-mx')) || 28.96;
        const my = parseFloat(styles.getPropertyValue('--hotspot-my')) || 58.19;
        const mw = parseFloat(styles.getPropertyValue('--hotspot-mw')) || 21.4;
        const cx = ox + (mx / 100) * dw;
        const cy = oy + (my / 100) * dh;
        const visW = (mw / 100) * dw;
        const visH = visW * 0.90;
        return { portrait: true, cw, ch, dw, dh, ox, oy, cx, cy, visW, visH };
      }

      const px = parseFloat(styles.getPropertyValue('--hotspot-x')) || 57;
      const py = parseFloat(styles.getPropertyValue('--hotspot-y')) || 53;
      const pw = parseFloat(styles.getPropertyValue('--hotspot-w')) || 13;
      const cx = ox + (px / 100) * dw;
      const cy = oy + (py / 100) * dh;
      const visW = (pw / 100) * dw;
      const visH = visW * 0.62;
      return { portrait: false, cw, ch, dw, dh, ox, oy, cx, cy, visW, visH };
    };

    const layoutAlley = () => {
      const box = getBrickBox();
      if (!box) return;
      const { portrait, dw, dh, ox, oy, cx, cy, visW, visH } = box;

      // 1. Clickable touch target centered squarely on the pale brick(s)
      if (hotspot) {
        const hw = Math.max(56, visW * (portrait ? 1.18 : 1.06));
        const hh = Math.max(56, visH * (portrait ? 1.18 : 1.06));
        hotspot.style.width = `${hw.toFixed(1)}px`;
        hotspot.style.height = `${hh.toFixed(1)}px`;
        hotspot.style.left = `${(cx - hw / 2).toFixed(1)}px`;
        hotspot.style.top = `${(cy - hh / 2).toFixed(1)}px`;
      }

      // 2. Soft feathered warm light locked directly onto the pale brick(s)
      if (fxBrick) {
        const gw = visW * (portrait ? 2.25 : 1.85);
        const gh = visH * (portrait ? 2.15 : 1.85);
        fxBrick.style.left = `${cx.toFixed(1)}px`;
        fxBrick.style.top = `${cy.toFixed(1)}px`;
        fxBrick.style.width = `${gw.toFixed(1)}px`;
        fxBrick.style.height = `${gh.toFixed(1)}px`;
      }

      // 3. Subtle violet shutter reflection locked to the metal shutter, never floating in the sky
      if (fxNeon) {
        const nx = ox + (portrait ? 0.51 : 0.92) * dw;
        const ny = oy + (portrait ? 0.50 : 0.47) * dh;
        const nw = dw * (portrait ? 0.28 : 0.24);
        const nh = dh * (portrait ? 0.44 : 0.46);
        fxNeon.style.left = `${nx.toFixed(1)}px`;
        fxNeon.style.top = `${ny.toFixed(1)}px`;
        fxNeon.style.width = `${nw.toFixed(1)}px`;
        fxNeon.style.height = `${nh.toFixed(1)}px`;
      }

      // 4. Falling brick cutout and glowing opening sized 1:1 to the masonry itself
      if (brickEl && holeEl) {
        const bw = visW * 1.08;
        const bh = portrait ? (bw * (192 / 211)) : (visH * 1.08);
        const bx = cx - bw / 2;
        const by = cy - bh / 2;
        brickEl.style.left = `${bx.toFixed(1)}px`;
        brickEl.style.top = `${by.toFixed(1)}px`;
        brickEl.style.width = `${bw.toFixed(1)}px`;
        brickEl.style.height = `${bh.toFixed(1)}px`;
        const hw = visW * 1.16;
        const hh = visH * 1.16;
        holeEl.style.left = `${(cx - hw / 2).toFixed(1)}px`;
        holeEl.style.top = `${(cy - hh / 2).toFixed(1)}px`;
        holeEl.style.width = `${hw.toFixed(1)}px`;
        holeEl.style.height = `${hh.toFixed(1)}px`;
      }
    };

    layoutAlley();
    window.addEventListener('resize', layoutAlley, { passive: true });
    if (photo) {
      if (photo.complete) layoutAlley();
      photo.addEventListener('load', layoutAlley);
    }

    // The finger rests on the glass for 80-120ms before release; that time is currently dead.
    // Dip the plate under the press so the spin reads as a slingshot release.
    let pressAnim = null;
    let pressAt = null;
    const pressIn = (ev) => {
      if (alley.classList.contains('is-opening') || alley.classList.contains('is-open')) return;
      const plate = alley.querySelector('[data-alley-plate]');
      if (!plate || window.__press === false) return;
      const f = pairPointIn(plate, hotspotEl);
      plate.style.transformOrigin = `${(f.x / f.w) * 100}% ${(f.y / f.h) * 100}%`;
      pressAt = { x: ev.clientX, y: ev.clientY };
      // The wall gives under the finger and the brick catches light: at 0.985 alone nobody
      // could tell it had been pressed at all.
      // 90ms of give, then a slow creep while the finger stays down, so a held press keeps
      // answering instead of freezing at one value.
      // Lean IN, not out: shrinking the plate pulls the photograph away from the frame and
      // shows the page behind it at the edges. Growing it toward the brick keeps every edge
      // covered and reads as the wall giving under the finger.
      pressAnim = plate.animate([
        { transform: 'scale(1)',     filter: 'brightness(1) saturate(1)',       offset: 0 },
        { transform: 'scale(1.045)', filter: 'brightness(1.26) saturate(1.06)', offset: 0.18 },
        { transform: 'scale(1.075)', filter: 'brightness(1.34) saturate(1.1)',  offset: 1 }
      ], { duration: 560, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    };
    const pressOut = () => {
      if (pressAnim) {
        const plate = alley.querySelector('[data-alley-plate]');
        pressAnim.cancel();
        pressAnim = null;
        if (plate && !alley.classList.contains('is-opening')) {
          plate.animate([{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
            { duration: 260, easing: 'cubic-bezier(.16,1,.3,1)' });
        }
      }
      pressAt = null;
    };
    enterButton.addEventListener('pointerdown', pressIn);
    enterButton.addEventListener('pointerup', pressOut);
    enterButton.addEventListener('pointercancel', pressOut);
    enterButton.addEventListener('pointerleave', pressOut);
    enterButton.addEventListener('pointermove', (ev) => {
      if (!pressAt) return;
      if (Math.abs(ev.clientX - pressAt.x) > 10 || Math.abs(ev.clientY - pressAt.y) > 10) pressOut();
    });

    enterButton.addEventListener('click', enter);
    alley.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); enter(); }
    });

    // Safety net only — it must never cut the entrance sequence short
    const safetyNet = () => {
      if (performance.now() - openAt < 2300) return;
      finish();
    };
    // If the tab is blurred/paused mid-reveal, the next real signal finishes the handover
    const handover = () => {
      if (performance.now() - openAt < 600) return;
      if (alley.classList.contains('is-opening') || alley.classList.contains('is-open')) finish();
      window.removeEventListener('focus', handover);
      window.removeEventListener('pointerdown', safetyNet);
      window.removeEventListener('keydown', safetyNet);
      window.removeEventListener('wheel', safetyNet);
      window.removeEventListener('scroll', safetyNet, true);
      document.removeEventListener('visibilitychange', finish);
    };
    window.addEventListener('focus', handover);
    window.addEventListener('pointerdown', safetyNet);
    window.addEventListener('keydown', safetyNet);
    window.addEventListener('wheel', safetyNet);
    window.addEventListener('scroll', safetyNet, true);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') handover(); });
  }

  /* Street ticker: scroll-driven (WCAG 2.2.2 — no clock motion beside the reader) */
  const tickerTrack = document.querySelector('[data-ticker-track]');
  if (tickerTrack) {
    const paintTicker = () => {
      const half = tickerTrack.scrollWidth / 2;
      const shift = (window.scrollY * 0.55) % half;
      tickerTrack.style.transform = `translate3d(${(-shift).toFixed(1)}px, 0, 0)`;
    };
    window.addEventListener('scroll', () => window.requestAnimationFrame(paintTicker), { passive: true });
    window.addEventListener('resize', () => window.requestAnimationFrame(paintTicker), { passive: true });
    paintTicker();
  }

  /* -------------------------------- world clock --------------------------------
     Three cities, one clock. Intl handles the DST rules and the offsets, so there is
     no table to go stale; the tick is re-armed on visibilitychange so a backgrounded
     tab stops burning a timer every second. */
  const clock = document.querySelector('[data-wclock]');
  if (clock) {
    const zones = Array.from(clock.querySelectorAll('time[data-tz]'));
    const stamp = (tz) => new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    });
    const paintClock = () => {
      const now = new Date();
      for (const el of zones) {
        const tz = el.getAttribute('data-tz');
        let text;
        try { text = stamp(tz).format(now); } catch (e) { text = '--:--:--'; }
        if (el.textContent !== text) el.textContent = text;
        el.setAttribute('datetime', now.toISOString());
      }
    };
    paintClock();
    let clockTimer = window.setInterval(paintClock, 1000);
    document.addEventListener('visibilitychange', () => {
      window.clearInterval(clockTimer);
      if (document.visibilityState === 'visible') { paintClock(); clockTimer = window.setInterval(paintClock, 1000); }
    });
  }

})();

/* --- Phone menu ------------------------------------------------------------------
   Below 900px the header hides .main-nav, which left Collection and Our approach
   unreachable on a phone. This is a disclosure: the button owns aria-expanded, the
   panel is real DOM (hidden), Escape closes it, and clicking away closes it. */
(function () {
  const toggle = document.querySelector('[data-nav-toggle]');
  const panel = document.querySelector('[data-nav-panel]');
  if (!toggle || !panel) return;

  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) { setOpen(false); toggle.focus(); }
  });

  document.addEventListener('click', (event) => {
    if (panel.hidden) return;
    if (panel.contains(event.target) || toggle.contains(event.target)) return;
    setOpen(false);
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 900 && !panel.hidden) setOpen(false);
  });
})();
