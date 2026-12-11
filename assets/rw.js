// Studio 01 rework — scroll reveals only. Everything else is CSS.
(() => {
  const els = document.querySelectorAll('.rw-reveal');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!els.length) return;
  if (reduce || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.05 }
  );
  els.forEach((el) => io.observe(el));
})();
