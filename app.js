const worker = new Worker('./worker.js', { type: 'module' });

let running = false;
let reqId = 0;
let currentTask = 'summarise';

// --- Task tabs ---
const tabs = document.querySelectorAll('.task-tab');

function activateTab(task) {
  currentTask = task;
  tabs.forEach(t => {
    const active = t.dataset.task === task;
    t.classList.toggle('bg-white', active);
    t.classList.toggle('shadow-sm', active);
    t.classList.toggle('text-gray-900', active);
    t.classList.toggle('text-gray-400', !active);
  });
  document.querySelectorAll('.task-panel').forEach(p => {
    p.classList.toggle('hidden', p.id !== `panel-${task}`);
  });
  clearOutput();
}

tabs.forEach(t => t.addEventListener('click', () => activateTab(t.dataset.task)));
activateTab('summarise');

// --- Sliders ---
function bindSlider(sliderId, displayId, fmt) {
  const el = document.getElementById(sliderId);
  const lbl = document.getElementById(displayId);
  const update = () => { lbl.textContent = fmt ? fmt(el.value) : el.value; };
  el.addEventListener('input', update);
  update();
}
bindSlider('summarise-length', 'summarise-length-val');
bindSlider('write-length',     'write-length-val');
bindSlider('write-temp',       'write-temp-val', v => (v / 100).toFixed(2));

// --- Examples ---
const EXAMPLES = {
  summarise: {
    text: `The Apollo program, also known as Project Apollo, was the third United States human spaceflight program carried out by the National Aeronautics and Space Administration (NASA), which succeeded in landing the first humans on the Moon from 1969 to 1972. First conceived during Dwight D. Eisenhower's administration as a three-person spacecraft to follow the one-person Project Mercury, which put the first Americans in space, Apollo was later dedicated to President John F. Kennedy's national goal for the 1960s of "landing a man on the Moon and returning him safely to the Earth" in an address to Congress on May 25, 1961. It used the Saturn family of rockets as launch vehicles. Apollo was the third American human spaceflight program to fly, preceded by the two-person Project Gemini conceived in 1961 to extend spaceflight capability in support of Apollo.`,
  },
  write: {
    prompt: `The old lighthouse stood at the edge of the cliff, its light long extinguished. Sarah climbed the worn stone steps,`,
  },
  qa: {
    context: `The Eiffel Tower is a wrought-iron lattice tower on the Champ de Mars in Paris, France. It is named after the engineer Gustave Eiffel, whose company designed and built the tower from 1887 to 1889 as the centerpiece of the 1889 World's Fair. The tower is 330 metres (1,083 ft) tall, about the same height as an 81-storey building, and the tallest structure in Paris. It was the world's tallest man-made structure from its completion until the Chrysler Building in New York City was topped out in 1930.`,
    question: `How tall is the Eiffel Tower?`,
  },
  translate: {
    text: `The weather today is beautiful. I would like to go for a walk in the park and enjoy the sunshine.`,
  },
};

document.querySelectorAll('.example-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const ex = EXAMPLES[currentTask];
    if (!ex) return;
    Object.entries(ex).forEach(([field, value]) => {
      const el = document.getElementById(`${currentTask}-${field}`);
      if (el) el.value = value;
    });
  });
});

// --- Run ---
document.getElementById('run-btn').addEventListener('click', run);

function run() {
  if (running) return;
  let inputs = {}, options = {};

  switch (currentTask) {
    case 'summarise': {
      inputs.text = document.getElementById('summarise-text').value.trim();
      if (!inputs.text) return showValidationError('Please enter text to summarise.');
      options.maxLength = parseInt(document.getElementById('summarise-length').value);
      break;
    }
    case 'write': {
      inputs.prompt = document.getElementById('write-prompt').value.trim();
      if (!inputs.prompt) return showValidationError('Please enter a writing prompt.');
      options.maxLength  = parseInt(document.getElementById('write-length').value);
      options.temperature = parseInt(document.getElementById('write-temp').value) / 100;
      break;
    }
    case 'qa': {
      inputs.context  = document.getElementById('qa-context').value.trim();
      inputs.question = document.getElementById('qa-question').value.trim();
      if (!inputs.context)  return showValidationError('Please enter context text.');
      if (!inputs.question) return showValidationError('Please enter a question.');
      break;
    }
    case 'translate': {
      inputs.text = document.getElementById('translate-text').value.trim();
      if (!inputs.text) return showValidationError('Please enter text to translate.');
      options.langPair = document.getElementById('translate-lang').value;
      break;
    }
  }

  setRunning(true);
  clearOutput();
  showStatus();

  worker.postMessage({ id: ++reqId, task: currentTask, inputs, options });
}

// --- Worker messages ---
worker.addEventListener('message', ({ data }) => {
  switch (data.type) {
    case 'progress':
      updateProgress(data);
      break;
    case 'result':
      showResult(data.result, data.meta);
      setRunning(false);
      break;
    case 'error':
      showError(data.message);
      setRunning(false);
      break;
  }
});

// --- UI state ---
function setRunning(state) {
  running = state;
  const btn = document.getElementById('run-btn');
  btn.disabled = state;
  btn.textContent = state ? 'Running…' : 'Run ▶';
}

function showStatus() {
  document.getElementById('status-area').classList.remove('hidden');
  document.getElementById('status-label').textContent = 'Loading model…';
  document.getElementById('progress-pct').textContent = '';
  document.getElementById('status-file').textContent = '';
  document.getElementById('progress-fill').style.width = '0%';
}

function updateProgress({ file, progress }) {
  const pct = Math.round(progress ?? 0);
  document.getElementById('progress-fill').style.width = `${pct}%`;
  document.getElementById('progress-pct').textContent = `${pct}%`;
  if (file) document.getElementById('status-file').textContent = file;
  if (pct >= 100) {
    document.getElementById('status-label').textContent = 'Running inference…';
    document.getElementById('status-file').textContent = '';
  }
}

function showResult(text, meta) {
  document.getElementById('status-area').classList.add('hidden');
  const area = document.getElementById('output-area');
  area.classList.remove('hidden');
  const out = document.getElementById('output-text');
  out.textContent = text;
  out.classList.remove('text-red-600');
  document.getElementById('output-meta').textContent = meta ?? '';
}

function showError(msg) {
  document.getElementById('status-area').classList.add('hidden');
  document.getElementById('output-area').classList.remove('hidden');
  const out = document.getElementById('output-text');
  out.textContent = `Error: ${msg}`;
  out.classList.add('text-red-600');
  document.getElementById('output-meta').textContent = '';
}

function showValidationError(msg) {
  showError(msg);
}

function clearOutput() {
  document.getElementById('output-area').classList.add('hidden');
  document.getElementById('status-area').classList.add('hidden');
}

// --- Copy ---
document.getElementById('copy-btn').addEventListener('click', () => {
  const text = document.getElementById('output-text').textContent;
  navigator.clipboard.writeText(text).then(() => {
    const btn = document.getElementById('copy-btn');
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy to clipboard'; }, 2000);
  });
});
