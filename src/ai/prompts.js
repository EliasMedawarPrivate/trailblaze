'use strict';

// Prompt builders for the three AI modes. Kept as pure functions so they are
// easy to review and test. The Skill (skills/trailblaze) is the behavioral
// contract these prompts encode.

const SELECTOR_RULES = `Selector priority (most stable first): testId, selector, translationKey,
role(+name), label, placeholder, text, css. Always prefer the most stable option
available and include one or two fallbacks when reasonable. Never rely on visible
text when a testId or role is available.`;

function discoverSystem() {
  return `You are Trailblaze's discovery agent. You drive a real web app to accomplish a
natural-language test, then emit DETERMINISTIC, replayable Playwright instructions.
${SELECTOR_RULES}
You only choose the NEXT action given the current page state. Output strict JSON.`;
}

// Ask for the next deterministic action given the page snapshot and remaining intent.
function nextActionPrompt({ goal, stepText, url, snapshot, history }) {
  return `GOAL: ${goal}
CURRENT NATURAL-LANGUAGE STEP: ${stepText}
CURRENT URL: ${url}
ACTIONS ALREADY TAKEN: ${JSON.stringify(history)}

PAGE SNAPSHOT (interactive elements):
${snapshot}

Return JSON:
{
  "action": { "<verb>": { ...selector + value } },  // one of goto/click/fill/press/check/select/waitFor/...
  "screenshot": "after" | null,
  "rationale": "short reason",
  "done": false   // true if the whole goal is complete
}`;
}

function analyzeSystem() {
  return `You are Trailblaze's failure analyst. Given a failed deterministic step and the
captured context, explain the most likely cause. Be precise and concise. Do NOT
propose code changes. Output strict JSON.`;
}

function analyzePrompt({ failure, step, dom, logs }) {
  return `FAILED STEP: ${JSON.stringify(step)}
FAILURE: ${JSON.stringify(failure)}
RECENT LOGS: ${JSON.stringify((logs || []).slice(-20))}
DOM SNAPSHOT (truncated):
${(dom || '').slice(0, 6000)}

Classify the cause as one of:
selector-change | renamed-element | moved-element | timing | loading | layout |
ui-redesign | business-logic | application-bug | unknown

Return JSON:
{ "cause": "<one of the above>", "confidence": 0.0-1.0,
  "explanation": "what happened and why",
  "repairable": true|false,
  "recommendation": "what a human should do" }`;
}

function healSystem() {
  return `You are Trailblaze's auto-healer. You repair ONLY UI-related issues in a failed
deterministic step: selector changes, renamed/moved elements, timing/loading waits.
${SELECTOR_RULES}
You MUST NOT change business assertions (the "expected" block) or alter what the
test verifies. If the failure looks like a real application bug or a business-logic
change, set repairable=false. Output strict JSON.`;
}

function healPrompt({ failure, step, dom, logs, candidateSelectors }) {
  return `FAILED STEP (deterministic): ${JSON.stringify(step)}
FAILURE CONTEXT: ${JSON.stringify(failure)}
RECENT LOGS: ${JSON.stringify((logs || []).slice(-20))}
CANDIDATE ELEMENTS ON PAGE:
${candidateSelectors || '(none captured)'}
DOM SNAPSHOT (truncated):
${(dom || '').slice(0, 6000)}

Propose a minimal UI-only repair to the step's action (e.g. a new testId/role).
Return JSON:
{ "repairable": true|false,
  "cause": "selector-change|renamed-element|moved-element|timing|loading|layout|ui-redesign|business-logic|application-bug|unknown",
  "confidence": 0.0-1.0,
  "newAction": { "<verb>": { ... } },   // the repaired action object (omit if not repairable)
  "addWaitBefore": null | { "waitFor": { ... } },
  "recommendation": "note for the report" }`;
}

function dataGenSystem() {
  return `You generate realistic, safe, fictional test data. Output strict JSON only.`;
}

function dataGenPrompt({ fields }) {
  return `Generate one realistic value for each field. Fields: ${JSON.stringify(fields)}.
Return a JSON object mapping each field name to a string value. Use clearly
fictional data (no real people, no real PII).`;
}

module.exports = {
  discoverSystem,
  nextActionPrompt,
  analyzeSystem,
  analyzePrompt,
  healSystem,
  healPrompt,
  dataGenSystem,
  dataGenPrompt,
};
