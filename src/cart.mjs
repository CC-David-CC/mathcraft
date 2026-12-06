import { drawCart, drawMotion, positionAt, rangeFor } from './cart-drawing.mjs';

const slots = ['1 · Top', '2 · Right', '3 · Bottom', '4 · Left'];
const measurements = [
  ['Peak-to-peak', 'mm'],
  ['Frequency', 'Hz'],
  ['Unbalance', 'g·mm'],
];
const runColors = ['current', 'pinned', 'points'];
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });
const fixedTime = time => time.toFixed(2) + ' s';
const metrics = () => measurements.map(([label, unit]) =>
  `<div><dt>${label}</dt><dd><strong>—</strong> <span>${unit}</span></dd></div>`).join('');
const comparePanel = index => `<article class="mc-card mc-cart-card" data-cart-compare="${index}">
  <h2></h2>
  <p data-details></p>
  <canvas class="mc-cart-plot" role="img" aria-label="Cart position over ten seconds"></canvas>
  <canvas class="mc-apparatus" role="img" aria-label="Animating cart and four-slot disk"></canvas>
  <dl class="mc-cart-metrics">${metrics()}</dl>
</article>`;

const markup = `
<header class="mc-cart-header">
  <div><h1>Rotating Unbalance</h1>
  <p>Place weights on the disk and see how the cart moves.</p></div>
  <button type="button" data-id="sweep">Frequency sweep</button>
</header>
<nav class="mc-cart-tabs" aria-label="Rotating Unbalance views">
  <button type="button" data-cart="setup" aria-pressed="true">Set up &amp; run</button>
  <button type="button" data-cart="compare" aria-pressed="false" disabled>Compare runs</button>
</nav>
<div class="mc-cart-layout" data-cart="setupView">
  <form class="mc-card mc-cart-card mc-cart-controls">
    <label class="mc-cart-speed">Motor speed (rpm)
      <input type="number" min="0" max="1000" step="1" value="300" required data-cart="speed">
    </label>
    <input type="range" min="0" max="1000" step="1" value="300" aria-label="Motor speed slider in rpm" data-cart="slider">
    <fieldset><legend>Masses on the disk</legend>
      <div class="mc-cart-weights">${slots.map((slot, index) =>
        `<label>${slot} (g)<input type="number" min="0" max="100" step="any" value="${index === 0 ? 20 : 0}" required data-slot></label>`).join('')}</div>
    </fieldset>
    <details><summary>Spring &amp; damping</summary>
      <p>Cart mass 1 kg · Spring stiffness 2,200 N/m · Slot radius 35 mm</p>
      <label>Damping (% of critical)
        <input type="number" min="0" max="100" step="any" value="10" required data-cart="damping">
      </label>
    </details>
    <button type="submit" class="mc-primary" data-cart="run">Run simulation</button>
    <p>Try 20 g in slot 1, then add 20 g to the opposite slot at the same speed.</p>
  </form>
  <div class="mc-cart-results">
    <section class="mc-card mc-cart-card" data-cart="apparatusCard">
      <div class="mc-cart-row"><h2>Cart and disk</h2><span data-cart="apparatusName">Current setup</span></div>
      <canvas data-cart="apparatus" class="mc-apparatus" role="img" aria-label="Cart on springs with four numbered slots"></canvas>
      <div class="mc-cart-row"><span>Cart travel exaggerated</span><span data-cart="position">0.00 mm</span></div>
    </section>
    <section class="mc-card mc-cart-card">
      <div class="mc-cart-row"><h2>Cart position over time</h2><span data-cart="resultName"></span></div>
      <ul class="mc-cart-legend" aria-label="Runs on the plot" data-cart="legend" hidden></ul>
      <canvas data-cart="plot" class="mc-cart-plot" role="img" aria-label="Cart position over ten seconds"></canvas>
      <dl class="mc-cart-metrics" data-cart="metrics">${metrics()}</dl>
    </section>
  </div>
</div>
<div class="mc-cart-results" data-cart="compareView" hidden>
  <div class="mc-card mc-cart-card mc-cart-row">
    <label>First run <select data-cart="left"></select></label>
    <label>Second run <select data-cart="right"></select></label>
    <span>Plots and cart motion use the same scale.</span>
  </div>
  <div class="mc-cart-pair">${[0, 1].map(comparePanel).join('')}</div>
</div>
<section class="mc-card mc-cart-card mc-cart-play" data-cart="playback" hidden aria-label="Motion playback">
  <button type="button" data-cart="play">Play motion</button>
  <label><span>Simulation time</span><input type="range" min="0" max="10" step="0.025" value="0" data-cart="seek"></label>
  <span data-cart="time">0.00 s</span>
</section>
<section class="mc-card mc-cart-card mc-cart-history" data-cart="history" hidden>
  <div class="mc-cart-row"><h2>Your runs</h2><span>Check a run to add it to the plot.</span></div>
  <div class="mc-scroll"><table><thead><tr>
    <th scope="col">Plot</th><th scope="col">Run</th><th scope="col">Masses 1–4 (g)</th><th scope="col">Speed (rpm)</th>
    <th scope="col">Damping (%)</th><th scope="col">Frequency (Hz)</th><th scope="col">Peak-to-peak (mm)</th><th scope="col">Remove</th>
  </tr></thead><tbody data-cart="rows"></tbody></table></div>
</section>
<p class="mc-cart-status" role="status" data-cart="status"></p>
`;

export function mountCart(root, {kernel, signal, activity}) {
  root.innerHTML = markup;
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const el = Object.fromEntries([...root.querySelectorAll('[data-cart]')].map(node => [node.dataset.cart, node]));
  const form = root.querySelector('form');
  const fields = [...root.querySelectorAll('[data-slot]')];
  const cards = [...root.querySelectorAll('[data-cart-compare]')];
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const runs = [];
  let nextId = 0, latest, time = 0, animation, comparing = false;
  let editing = false;
  const on = (node, event, fn, capture = false) => node.addEventListener(event, fn, {signal, capture});

  function inputs() {
    return {
      rpm: el.speed.valueAsNumber,
      weights: fields.map(field => field.valueAsNumber),
      damping: el.damping.valueAsNumber,
    };
  }

  function writeMetrics(container, run) {
    [...container.querySelectorAll('dd strong')].forEach((item, index) => {
      item.textContent = run ? number.format(run.summary[[1, 0, 2][index]]) : '—';
    });
  }

  function selectedPair() {
    return [el.left, el.right].map(select => runs.find(run => String(run.id) === select.value));
  }

  function render() {
    if (root.hidden) return;
    const shown = runs.filter(run => run.shown);
    const pair = selectedPair();
    const plotRange = rangeFor(shown);
    const pairRange = rangeFor(pair.filter(Boolean));
    const displayed = editing ? undefined : latest;
    const setup = displayed ?? inputs();
    const setupPosition = positionAt(displayed, time);
    if (!comparing) {
      drawMotion(el.plot, shown, plotRange, time);
      drawCart(el.apparatus, setup, setupPosition, rangeFor(displayed ? [displayed] : []), displayed ? time : 0);
      el.apparatusName.textContent = displayed ? displayed.name + ' · ' + displayed.rpm + ' rpm' : 'Current setup';
      el.position.textContent = number.format(setupPosition) + ' mm';
    } else {
      pair.forEach((run, index) => {
        if (!run) return;
        const card = cards[index];
        drawMotion(card.querySelector('.mc-cart-plot'), [run], pairRange, time);
        drawCart(card.querySelector('.mc-apparatus'), run, positionAt(run, time), pairRange, time, run.color);
      });
    }
    el.time.textContent = fixedTime(time);
    if (doc.activeElement !== el.seek || animation) el.seek.value = String(time);
  }

  function updateDetails() {
    el.resultName.textContent = latest ? 'Latest · ' + latest.name : '';
    writeMetrics(el.metrics, latest);
    selectedPair().forEach((run, index) => {
      if (!run) return;
      const card = cards[index];
      card.querySelector('h2').textContent = run.name;
      card.querySelector('[data-details]').textContent =
        run.weights.join(' · ') + ' g · ' + run.rpm + ' rpm · ' + run.damping + '% damping';
      writeMetrics(card, run);
    });
  }

  function updateLegend() {
    const shown = runs.filter(run => run.shown);
    el.legend.hidden = shown.length === 0;
    el.legend.replaceChildren(...shown.map((run, index) => {
      const item = doc.createElement('li');
      item.dataset.paint = run.color;
      item.classList.toggle('mc-cart-dashed', index % 2 === 1);
      item.textContent = run.name + ' · ' + run.rpm + ' rpm';
      return item;
    }));
  }

  function updateHistory() {
    const current = [el.left.value, el.right.value];
    for (const [index, select] of [el.left, el.right].entries()) {
      select.replaceChildren(...runs.map(run => new win.Option(run.name, String(run.id))));
      const exists = runs.some(run => String(run.id) === current[index]);
      select.value = exists ? current[index] : String(runs.at(index === 0 ? -2 : -1)?.id ?? '');
    }
    if (runs.length > 1 && el.left.value === el.right.value) {
      el.right.value = String(runs.findLast(run => String(run.id) !== el.left.value).id);
    }
    const rows = doc.createDocumentFragment();
    for (const run of runs) {
      const row = doc.createElement('tr');
      const shown = doc.createElement('input');
      shown.type = 'checkbox';
      shown.checked = run.shown;
      shown.dataset.run = String(run.id);
      shown.setAttribute('aria-label', 'Show ' + run.name);
      row.insertCell().append(shown);
      const name = row.insertCell();
      name.dataset.paint = run.color;
      name.textContent = run.name;
      for (const value of [run.weights.join(' · '), run.rpm, run.damping, number.format(run.summary[0]), number.format(run.summary[1])]) {
        row.insertCell().textContent = value;
      }
      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.dataset.run = String(run.id);
      remove.setAttribute('aria-label', 'Remove ' + run.name);
      row.insertCell().append(remove);
      rows.append(row);
    }
    el.rows.replaceChildren(rows);
    updateLegend();
    el.history.hidden = runs.length === 0;
    el.playback.hidden = runs.length === 0;
    el.compare.disabled = runs.length < 2;
    el.compare.textContent = runs.length ? 'Compare runs (' + runs.length + ')' : 'Compare runs';
    if (comparing && el.compare.disabled) setMode(false);
    updateDetails();
    render();
  }

  function pause() {
    if (animation) win.cancelAnimationFrame(animation);
    animation = undefined;
    el.play.textContent = 'Play motion';
  }

  function play() {
    if (!latest) return;
    editing = false;
    if (time >= 10) time = 0;
    let previous = win.performance.now();
    el.play.textContent = 'Pause motion';
    function frame(now) {
      if (root.hidden || signal.aborted) { pause(); return; }
      time = Math.min(10, time + Math.max(0, now - previous) / 1000);
      previous = now;
      render();
      if (time < 10) animation = win.requestAnimationFrame(frame);
      else pause();
    }
    animation = win.requestAnimationFrame(frame);
  }

  function setMode(compare) {
    pause();
    comparing = compare;
    el.setupView.hidden = compare;
    el.compareView.hidden = !compare;
    el.setup.setAttribute('aria-pressed', String(!compare));
    el.compare.setAttribute('aria-pressed', String(compare));
    updateDetails();
    render();
  }

  on(el.speed, 'input', () => {
    if (Number.isFinite(el.speed.valueAsNumber)) el.slider.value = el.speed.value;
  });
  on(el.slider, 'input', () => { el.speed.value = el.slider.value; });
  on(form, 'input', () => {
    const values = inputs();
    const unchanged = latest && [values.rpm, values.damping, ...values.weights].join() ===
      [latest.rpm, latest.damping, ...latest.weights].join();
    if (![values.rpm, ...values.weights].every(Number.isFinite)) return;
    editing = !unchanged;
    pause();
    render();
  });
  on(form, 'invalid', event => {
    const details = event.target.closest('details');
    if (details) details.open = true;
  }, true);
  on(form, 'submit', event => {
    event.preventDefault();
    if (el.run.disabled) return;
    if (runs.length >= 8) {
      el.status.textContent = 'Remove a run before adding another.';
      return;
    }
    const values = inputs();
    pause();
    const controls = [...fields, el.speed, el.slider, el.damping];
    for (const control of controls) control.disabled = true;
    el.run.disabled = true;
    el.status.textContent = 'Calculating in GNU Octave…';
    activity(async () => {
      const result = await kernel.request('cart', values);
      if (signal.aborted) return;
      if (result.motion.length !== 4001 || result.motion.some(row => !row.every(Number.isFinite))) {
        throw Error('Octave returned an incomplete simulation.');
      }
      const id = nextId++;
      latest = { ...values, ...result, id, name: 'Run ' + (id + 1), color: runColors[id % runColors.length], shown: true };
      runs.push(latest);
      editing = false;
      time = 0;
      updateHistory();
      el.status.textContent = latest.name + ' complete. Peak-to-peak ' + number.format(latest.summary[1]) + ' mm.';
      if (!reduced.matches && !root.hidden) {
        if (root.clientWidth < 730) el.apparatusCard.scrollIntoView({block:'nearest'});
        play();
      }
    }).catch(error => {
      if (!signal.aborted) el.status.textContent = error.message;
    }).finally(() => {
      if (signal.aborted) return;
      for (const control of controls) control.disabled = false;
      el.run.disabled = false;
    });
  });
  on(el.rows, 'change', event => {
    const run = runs.find(entry => String(entry.id) === event.target.dataset.run);
    if (run) run.shown = event.target.checked;
    updateLegend();
    render();
  });
  on(el.rows, 'click', event => {
    if (!event.target.matches('button[data-run]')) return;
    const index = runs.findIndex(run => String(run.id) === event.target.dataset.run);
    if (index < 0) return;
    runs.splice(index, 1);
    latest = runs.at(-1);
    pause();
    time = 0;
    updateHistory();
  });
  on(el.setup, 'click', () => setMode(false));
  on(el.compare, 'click', () => setMode(true));
  for (const [select, other] of [[el.left, el.right], [el.right, el.left]]) {
    on(select, 'change', () => {
      if (select.value === other.value) other.value = String(runs.find(run => String(run.id) !== select.value).id);
      updateDetails();
      render();
    });
  }
  on(el.play, 'click', () => animation ? pause() : play());
  on(el.seek, 'input', () => {
    pause();
    editing = false;
    time = Number(el.seek.value);
    render();
  });

  const resize = new win.ResizeObserver(render);
  for (const canvas of root.querySelectorAll('canvas')) resize.observe(canvas);
  signal.addEventListener('abort', () => { pause(); resize.disconnect(); }, {once:true});
  return { draw: render, pause };
}
