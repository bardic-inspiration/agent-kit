// PostToolUse on the desktop app's `start_session`: a session started there is nested under the one that
// started it, which is woken after every turn it takes. For a worker that is the point. For an
// orchestrator it is a second listener on the same build, so whoever started it is told to let it go.
import { roleIn } from './context.mjs';
import { isSubagent, runHook, tell } from './input.mjs';

/** How a prompt with no role line says that its session runs a plan. Only plain ways, because a worker that is let go can't wake whoever waits for it. */
const RUNS_A_PLAN = /^\s*\/(?:agent-kit:)?sentinel\b|\brun (?:the )?[`"]?\/?(?:agent-kit:)?sentinel\b|^\s*you(?:'re| are) (?:the|an) orchestrator\b/im;

runHook(({ event }) => {
  const { prompt = '' } = event.tool_input ?? {};
  const named = roleIn(prompt);
  if (isSubagent(event) || !(named ? named.role === 'orchestrator' : RUNS_A_PLAN.test(prompt))) return;
  tell('PostToolUse', 'That session is an orchestrator. It reports to the owner itself, and as things stand every turn it takes wakes you too. As soon as it has a session id, now or once the owner has started it from its card, call `mcp__ccd_session_mgmt__detach_session` with that id. If a note about one of its turns still reaches you, detach it then, and relay nothing. If you are handing a run over to it, finish your handover steps as usual: it messages you once its own check is set. Otherwise don\'t watch the build.');
});
