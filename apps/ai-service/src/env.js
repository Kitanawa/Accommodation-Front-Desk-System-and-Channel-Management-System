// Settings come from the .env file of this service. A value there wins over a Windows/system variable with the same name
// (for example an old OPENAI_API_KEY); process.loadEnvFile() does the opposite. An empty value in .env is ignored.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export function loadEnv(file = new URL('../.env', import.meta.url), env = process.env) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return []; }   // no .env file: system variables and defaults apply
  const replaced = [];
  for (const [name, value] of Object.entries(parseEnv(text))) {
    if (!value) continue;
    if (env[name] && env[name] !== value) replaced.push(name);
    env[name] = value;
  }
  return replaced;   // names only, never values
}
