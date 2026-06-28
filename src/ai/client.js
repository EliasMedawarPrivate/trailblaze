'use strict';

// Thin wrapper around the Anthropic SDK. Isolated here so the rest of Trailblaze
// runs with zero AI. Only discover/analyze/heal touch this module.
//
// Requires ANTHROPIC_API_KEY in the environment and `@anthropic-ai/sdk` installed
// (Node 18+). Provides a graceful, actionable error otherwise.

function isAvailable() {
  if (!process.env.ANTHROPIC_API_KEY) return false;
  try {
    require.resolve('@anthropic-ai/sdk');
    return true;
  } catch {
    return false;
  }
}

function assertAvailable() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set. AI modes (discover/analyze/heal) need it. ' +
        'Export it or add it to a .env. Replay does NOT require AI.'
    );
  }
  try {
    require.resolve('@anthropic-ai/sdk');
  } catch {
    throw new Error('@anthropic-ai/sdk is not installed. Run `npm install`. (Replay does not need it.)');
  }
}

function makeClient() {
  assertAvailable();
  const Anthropic = require('@anthropic-ai/sdk');
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}

// Ask the model for a JSON object. `schemaHint` is appended to the prompt to
// steer the shape. Returns the parsed object.
async function askJSON({ model, maxTokens = 4096, system, prompt }) {
  const client = makeClient();
  const msg = await client.messages.create({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  const text = (msg.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
  return parseJSONLoose(text);
}

// Tolerant JSON extraction (handles ```json fences and surrounding prose).
function parseJSONLoose(text) {
  if (!text) throw new Error('empty AI response');
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : text;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end !== -1) return JSON.parse(candidate.slice(start, end + 1));
    throw new Error('could not parse JSON from AI response');
  }
}

module.exports = { isAvailable, assertAvailable, makeClient, askJSON, parseJSONLoose };
