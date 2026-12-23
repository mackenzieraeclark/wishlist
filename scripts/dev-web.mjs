// `npm run web`: starts the link-preview proxy and the Expo web preview together.
import { spawn } from 'node:child_process';
const port = process.env.PREVIEW_PROXY_PORT ?? '8787';
const env = { ...process.env, EXPO_PUBLIC_LINK_PROXY: `http://127.0.0.1:${port}`, PREVIEW_PROXY_PORT: port };
const kids = [
  spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/preview-proxy.ts'], { stdio: 'inherit', env }),
  spawn('npx', ['expo', 'start', '--web'], { stdio: 'inherit', env, shell: process.platform === 'win32' }),
];
const stop = () => kids.forEach((k) => { try { k.kill(); } catch { /* already gone */ } });
kids.forEach((k) => k.on('exit', stop));
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => { stop(); process.exit(0); }));
