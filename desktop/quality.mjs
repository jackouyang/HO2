// Local Q4 implementation, reviewed for V0.3
function qualityGate(steps, verified) {
  if (!Array.isArray(steps) || steps.length === 0 || verified !== true) {
    return "unchecked";
  }

  var hasTimeoutOrAborted = false;
  var hasFailure = false;

  for (var i = 0; i < steps.length; i++) {
    var step = steps[i];

    if (step === null || step === undefined || typeof step !== "object" || Array.isArray(step)) {
      hasFailure = true;
      continue;
    }

    if (step.timeout === true || step.aborted === true) {
      hasTimeoutOrAborted = true;
    }

    var exit = step.exit;

    if (exit === null || exit === undefined || typeof exit !== "number" || exit !== 0) {
      hasFailure = true;
    }
  }

  if (hasTimeoutOrAborted) {
    return "interrupted";
  }

  if (hasFailure) {
    return "failed";
  }

  return "passed";
}
export {qualityGate}
