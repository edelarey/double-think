import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverEntry = path.join(root, 'server/index.js');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

if (!fs.existsSync(viteBin)) {
  throw new Error(`Vite CLI not found at ${viteBin}. Run npm install.`);
}

function leftoverPids(pattern) {
  try {
    const out = execFileSync('pgrep', ['-af', pattern], { encoding: 'utf8' });
    return out.split('\n').flatMap((line) => {
      const trimmed = line.trim();
      if (!trimmed) return [];
      const space = trimmed.indexOf(' ');
      const pid = Number(space === -1 ? trimmed : trimmed.slice(0, space));
      const cmd = space === -1 ? '' : trimmed.slice(space + 1);
      if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return [];
      if (!cmd.includes('node')) return [];
      if (cmd.includes('pgrep') || cmd.includes('scripts/dev.mjs')) return [];
      return [pid];
    });
  } catch {
    return [];
  }
}

function leftoverPatterns() {
  return [
    serverEntry,
    path.join(root, 'node_modules/vite/bin/vite.js'),
    path.join(root, 'node_modules/.bin/vite'),
  ];
}

function stopLeftovers(signal = 'SIGTERM') {
  const pids = new Set(leftoverPatterns().flatMap(leftoverPids));
  if (pids.size === 0) return 0;
  console.log(`Stopping leftover DoubleThink process(es): ${[...pids].join(', ')}`);
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
  return pids.size;
}

function waitForPort(port, timeoutMs = 4000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const probe = net.createServer();
      probe.once('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error(`Port ${port} is still in use. Run: npm run stop`));
          return;
        }
        setTimeout(tryOnce, 150);
      });
      probe.once('listening', () => {
        probe.close(() => resolve());
      });
      probe.listen(port, '0.0.0.0');
    };
    tryOnce();
  });
}

const children = [];
let exiting = false;

function run(label, args) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  child.on('exit', (code, signal) => {
    if (exiting) return;
    console.log(`[${label}] stopped (${signal || code})`);
    shutdown(code ?? 1);
  });
  children.push({ label, child });
}

function alive(entry) {
  return entry.child.exitCode == null && entry.child.signalCode == null;
}

function signalAll(sig) {
  for (const entry of children) {
    if (!alive(entry) || !entry.child.pid) continue;
    try {
      process.kill(entry.child.pid, sig);
    } catch {
      // already gone
    }
  }
}

function allStopped() {
  return children.every((entry) => !alive(entry));
}

function shutdown(code = 0) {
  if (exiting) {
    signalAll('SIGKILL');
    process.exit(code);
    return;
  }
  exiting = true;
  console.log('\nShutting down API and Vite...');
  signalAll('SIGTERM');

  const forceAt = setTimeout(() => {
    if (!allStopped()) {
      console.log('Forcing remaining processes to exit...');
      signalAll('SIGKILL');
    }
    process.exit(code);
  }, 5000);

  const poll = setInterval(() => {
    if (!allStopped()) return;
    clearInterval(poll);
    clearTimeout(forceAt);
    console.log('Stopped.');
    process.exit(code);
  }, 50);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const apiPort = Number(process.env.PORT) || 3000;
const clientPort = Number(process.env.VITE_PORT) || 5173;

async function main() {
  if (stopLeftovers('SIGTERM') > 0) {
    try {
      await waitForPort(apiPort, 2000);
    } catch {
      stopLeftovers('SIGKILL');
    }
  }

  await waitForPort(apiPort);
  await waitForPort(clientPort);

  console.log(`Starting API on http://localhost:${apiPort} and Vite on http://localhost:${clientPort}`);
  console.log('Ctrl+C stops both.\n');
  run('server', [serverEntry]);
  run('client', [viteBin]);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
