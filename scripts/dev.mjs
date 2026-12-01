import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const rootDir = resolve(import.meta.dirname, '..');

const services = [
  { name: 'server', dir: 'server', color: '\x1b[36m' },
  { name: 'client', dir: 'client', color: '\x1b[35m' },
];

const RESET = '\x1b[0m';
const RED = '\x1b[31m';

for (const svc of services) {
  if (!existsSync(resolve(rootDir, svc.dir, 'node_modules'))) {
    console.error(
      `${RED}Missing dependencies in "${svc.dir}/". Run "npm --prefix ${svc.dir} install" first.${RESET}`
    );
    process.exit(1);
  }
}

function prefixStream(stream, prefix, target) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      target.write(`${prefix} ${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      target.write(`${prefix} ${buffer}\n`);
      buffer = '';
    }
  });
}

function spawnNpmDev(dir) {
  const npmExecPath = process.env.npm_execpath;
  const env = { ...process.env, FORCE_COLOR: '1' };

  if (npmExecPath && /\.[cm]?js$/i.test(npmExecPath)) {
    return spawn(process.execPath, [npmExecPath, '--prefix', dir, 'run', 'dev'], {
      cwd: rootDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  return spawn('npm', ['--prefix', dir, 'run', 'dev'], {
    cwd: rootDir,
    env,
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const children = new Map();
let shuttingDown = false;

function killChild(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children.values()) {
    killChild(child);
  }
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const svc of services) {
  const prefix = `${svc.color}[${svc.name}]${RESET}`;
  const child = spawnNpmDev(svc.dir);
  children.set(svc.name, child);

  prefixStream(child.stdout, prefix, process.stdout);
  prefixStream(child.stderr, prefix, process.stderr);

  child.on('error', (err) => {
    console.error(`${prefix} ${RED}Failed to start: ${err.message}${RESET}`);
    shutdown(1);
  });

  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    if (code !== 0) {
      console.error(
        `${prefix} ${RED}Exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'})${RESET}`
      );
      shutdown(code || 1);
    } else {
      shutdown(0);
    }
  });
}
