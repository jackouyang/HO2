// Adapted from Q-set Studio 0.20.17, chat-core.js. See licenses/Studio-LICENSE
function thinkingMode(saved = {}) {
  return ['none','low','medium','unlimited'].includes(saved.thinking_mode)
    ? saved.thinking_mode : saved.thinking === false ? 'none' : 'unlimited';
}
function thinkingOptions(mode) {
  const budget = {none:0,low:512,medium:2048,unlimited:-1}[mode];
  if (budget == null) throw new Error('Choose a supported thinking mode.');
  return {reasoning_format:'deepseek',reasoning_budget_tokens:budget,
    chat_template_kwargs:{enable_thinking:mode !== 'none'}};
}
function contextMeter(capacity,usage) {
  const valid = Number.isFinite(capacity) && capacity > 0 && usage &&
    Number.isFinite(usage.prompt_tokens) && usage.prompt_tokens >= 0 &&
    Number.isFinite(usage.completion_tokens) && usage.completion_tokens >= 0;
  if (!valid) return {tone:'unknown',percent:null,used:null,remaining:null};
  const used = usage.prompt_tokens + usage.completion_tokens, percent = 100 * used / capacity;
  return {used,remaining:Math.max(0,capacity-used),percent,tone:percent>=90?'danger':percent>=75?'warning':'ok'};
}
export {contextMeter,thinkingOptions}
