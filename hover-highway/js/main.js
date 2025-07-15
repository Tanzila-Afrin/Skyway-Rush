// Connects the keyboard, the page and the game loop.

const byId = (id) => document.getElementById(id);
const page = {
  distance: byId('distance'), best: byId('best'), speed: byId('speed'),
  boostBar: byId('boost'), boostFill: byId('boost-fill'), hud: byId('hud'),
  menu: byId('menu'), title: byId('title'), message: byId('message'), start: byId('start'), viewLabel: byId('view-label'), sound: byId('sound'),
};
const metres = (n) => `${n.toLocaleString('en-US')} m`;

function showMenu(title, message, button) {
  page.title.textContent = title;
  page.message.textContent = message;
  page.start.textContent = button;
  page.menu.hidden = false;
}

function runApp() {
  const renderer = new Renderer(byId('scene'));
  renderer.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const game = new Game();
  const sound = new Sound();
  let paused = false, shownState = 'ready', leftover = 0, last = performance.now();

  function begin() {
    sound.unlock();
    if (paused) { setPaused(false); return; }
    if (game.state !== 'ready' && game.state !== 'over') return;
    game.start();
    shownState = 'playing';
    leftover = 0;
    page.menu.hidden = true;
    page.start.blur();
  }

  function setPaused(value) {
    if (value && game.state !== 'playing') return;
    paused = value;
    game.input.left = game.input.right = game.input.boost = false;
    if (paused) showMenu('Paused', 'The road will wait.', 'Resume');
    else page.menu.hidden = true;
  }

  function describeView() {
    const { camera, wireframe, flat } = renderer.view;
    page.viewLabel.textContent = `${CAMERAS[camera]} camera, ${wireframe ? 'wireframe' : flat ? 'flat shading' : 'smooth shading'}`;
  }

  function describeSound() { page.sound.textContent = sound.on ? 'Sound on' : 'Sound off'; }

  function toggleSound() {
    sound.setOn(!sound.on);
    sound.unlock();
    describeSound();
  }

  const held = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'boost' };
  const actions = {
    Enter: begin,
    KeyR: begin,
    KeyP: () => setPaused(!paused),
    KeyM: toggleSound,
    KeyC: () => { renderer.view.camera = (renderer.view.camera + 1) % CAMERAS.length; describeView(); },
    KeyV: () => { renderer.view.wireframe = !renderer.view.wireframe; describeView(); },
    KeyF: () => { renderer.view.flat = !renderer.view.flat; describeView(); },
  };
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Let Space and Enter press the sound button when it has keyboard focus.
    if (event.target === page.sound && (event.code === 'Space' || event.code === 'Enter')) return;
    if (held[event.code]) {
      event.preventDefault();
      if (event.code === 'Space' && !event.repeat && game.state === 'ready') begin();
      else if (!paused) game.input[held[event.code]] = true;
    } else if (actions[event.code] && !event.repeat) {
      event.preventDefault();
      actions[event.code]();
    }
  });
  addEventListener('keyup', (event) => {
    if (held[event.code]) game.input[held[event.code]] = false;
  });
  addEventListener('blur', () => setPaused(true));
  page.start.addEventListener('click', begin);
  page.sound.addEventListener('click', (event) => {
    toggleSound();
    // After a mouse click, give Space back to the boost control.
    if (event.detail > 0) page.sound.blur();
  });
  document.addEventListener('visibilitychange', () => sound.setHidden(document.hidden));

  function updatePage() {
    const ended = game.state === 'over' || game.state === 'falling' || game.state === 'crashed';
    page.distance.textContent = metres(ended ? game.finalDistance : game.distance);
    page.best.textContent = `Best ${metres(Math.max(game.best, ended ? 0 : game.distance))}`;
    page.speed.textContent = `${Math.round(game.speed * 3.6)} km/h`;
    page.boostFill.style.transform = `scaleX(${game.boost})`;
    page.boostBar.setAttribute('aria-valuenow', Math.round(game.boost * 100));
    page.hud.hidden = game.state === 'ready' || game.state === 'over';
    if (game.state !== shownState) {
      shownState = game.state;
      if (game.state === 'over') {
        const reason = game.drop > 0 ? 'You went over the edge.' : 'You hit traffic.';
        showMenu(metres(game.finalDistance), game.newBest ? `${reason} That's your best run yet.` : `${reason} Best: ${metres(game.best)}.`, 'Race again');
      }
    }
  }

  function frame(now) {
    // Long pauses (a hidden tab, for example) are cut short, not replayed.
    leftover += Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused) leftover = 0;
    while (leftover >= STEP) {
      game.step();
      leftover -= STEP;
    }
    for (const event of game.events.splice(0)) sound.play(event);
    sound.update(game, paused);
    renderer.draw(game);
    updatePage();
    requestAnimationFrame(frame);
  }
  describeView();
  describeSound();
  requestAnimationFrame(frame);

  // For demos, from the browser console: HoverHighway.setTime(1) jumps to night.
  window.HoverHighway = {
    game,
    renderer,
    sound,
    setTime: (value) => { game.dayOverride = value; },
    step(count) { for (let i = 0; i < count; i++) game.step(); renderer.draw(game); updatePage(); },
  };
}

try {
  runApp();
} catch (error) {
  console.error(error);
  showMenu('Hover Highway', 'This game needs WebGL2. Try a current version of Chrome, Edge or Firefox with graphics acceleration on.', 'Unavailable');
  page.start.disabled = true;
}
