import { access, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
const examplePath = fileURLToPath(new URL('../.env.example', import.meta.url));

try {
  await access(envPath, constants.F_OK);
  console.info('backend/.env already exists; left it unchanged.');
} catch {
  const template = await readFile(examplePath, 'utf8');
  const localSecret = randomBytes(32).toString('base64url');
  const localConfig = template.replace(/^JWT_ACCESS_SECRET=.*$/m, `JWT_ACCESS_SECRET=${localSecret}`);
  await writeFile(envPath, localConfig, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  console.info('Created backend/.env with local MongoDB defaults and a generated development JWT secret.');
}
