(() => {
  const story = document.querySelector('.why-story');
  if (!story) return;
  const stage = story.querySelector('.why-stage');
  const lines = [...stage.querySelectorAll('.why-lines > p')];
  const motion = matchMedia('(min-height: 451px) and (prefers-reduced-motion: no-preference)');
  let frame = 0;
  let previous = -1;

  function paint() {
    frame = 0;
    const bounds = story.getBoundingClientRect();
    const travel = Math.max(1, bounds.height - stage.offsetHeight);
    const progress = Math.max(0, Math.min(1, -bounds.top / travel));
    if (progress === previous) return;
    previous = progress;
    const position = progress * (lines.length - 1);
    lines.forEach((line, index) => {
      const distance = Math.max(-1, Math.min(1, index - position));
      // Hold each sentence steady, then move it through the same reading position.
      const fade = Math.max(0, Math.min(1, (Math.abs(distance) - 0.22) / 0.28));
      line.style.opacity = String(1 - fade);
      line.style.transform = 'translateY(' + (Math.sign(distance) * fade * 0.72) + 'em)';
    });
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function configure() {
    story.classList.toggle('is-pinned', motion.matches);
    if (motion.matches) {
      paint();
      window.addEventListener('scroll', schedule, { passive: true });
      window.addEventListener('resize', schedule);
      window.addEventListener('pageshow', schedule);
    } else {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('pageshow', schedule);
      cancelAnimationFrame(frame);
      frame = 0;
      previous = -1;
      lines.forEach(line => {
        line.style.removeProperty('opacity');
        line.style.removeProperty('transform');
      });
    }
  }

  configure();
  motion.addEventListener('change', configure);
})();
