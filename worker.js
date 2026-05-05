import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;

const TASK_CONFIG = {
  summarise: { task: 'summarization',        model: 'Xenova/distilbart-cnn-6-6' },
  write:     { task: 'text-generation',      model: 'Xenova/gpt2' },
  qa:        { task: 'question-answering',   model: 'Xenova/distilbert-base-uncased-distilled-squad' },
};

const pipes = {};

function progress_callback(data) {
  if (data.status === 'progress') {
    self.postMessage({
      type: 'progress',
      file: data.file,
      loaded: data.loaded,
      total: data.total,
      progress: data.progress,
    });
  } else if (data.status === 'done') {
    self.postMessage({ type: 'progress', file: data.file, progress: 100 });
  }
}

async function getPipe(taskKey, modelOverride) {
  const cacheKey = modelOverride ?? taskKey;
  if (pipes[cacheKey]) return pipes[cacheKey];

  const cfg = modelOverride
    ? { task: 'translation', model: modelOverride }
    : TASK_CONFIG[taskKey];

  pipes[cacheKey] = await pipeline(cfg.task, cfg.model, { progress_callback });
  return pipes[cacheKey];
}

self.addEventListener('message', async ({ data: { id, task, inputs, options } }) => {
  try {
    let result, meta;

    switch (task) {
      case 'summarise': {
        const pipe = await getPipe('summarise');
        const out = await pipe(String(inputs.text), {
          max_length: options.maxLength,
          min_length: Math.min(20, options.maxLength - 10),
        });
        result = out[0].summary_text;
        break;
      }

      case 'write': {
        const pipe = await getPipe('write');
        const out = await pipe(String(inputs.prompt), {
          max_new_tokens: options.maxLength,
          temperature: options.temperature,
          do_sample: options.temperature > 0.01,
        });
        result = out[0].generated_text;
        break;
      }

      case 'qa': {
        const pipe = await getPipe('qa');
        const out = await pipe(String(inputs.question), { context: String(inputs.context) });
        result = out.answer;
        meta = `Confidence: ${(out.score * 100).toFixed(1)}%`;
        break;
      }

      case 'translate': {
        const model = `Xenova/opus-mt-${options.langPair}`;
        const pipe = await getPipe('translate', model);
        const out = await pipe(String(inputs.text));
        result = out[0].translation_text;
        break;
      }
    }

    self.postMessage({ type: 'result', id, result, meta });
  } catch (err) {
    self.postMessage({ type: 'error', id, message: err.message });
  }
});
