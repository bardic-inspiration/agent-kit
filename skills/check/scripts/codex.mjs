// Inspect a new local CLI process without starting a thread or trusting hooks.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';

const plugin = 'agent-kit@agent-kit';

export async function discover(cwd, env) {
  const child = spawn('codex', ['app-server'], { cwd, env, timeout: 15000 });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let errors = '';
  child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-1000); });
  const send = (message) => child.stdin.write(JSON.stringify(message) + '\n');
  async function request(id, method, params) {
    send({ id, method, params });
    while (true) {
      const { done, value } = await lines.next();
      if (done) throw new Error(`No reply to ${method}: ${errors}`);
      const reply = JSON.parse(value);
      if (reply.id !== id) continue;
      if (reply.error) throw new Error(reply.error.message);
      return reply.result;
    }
  }
  try {
    await request(1, 'initialize', { clientInfo: { name: 'agent-kit', version: '1' } });
    send({ method: 'initialized' });
    const skills = await request(2, 'skills/list', { cwds: [cwd], forceReload: true });
    const hooks = await request(3, 'hooks/list', { cwds: [cwd] });
    return { skills: skills.data[0].skills, hooks: hooks.data[0].hooks.filter((h) => h.pluginId === plugin) };
  } finally {
    child.stdin.end();
    child.kill();
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const { skills, hooks } = await discover(process.cwd(), process.env);
  console.log(JSON.stringify({
    skills: skills.filter((s) => s.pluginId === plugin).map(({ name, enabled, path }) => ({ name, enabled, path })),
    hooks: hooks.map(({ eventName, command, enabled, trustStatus }) => ({ eventName, command, enabled, trustStatus })),
  }, null, 2));
}
