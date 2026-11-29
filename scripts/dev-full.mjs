import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const services = [
  { name: 'backend', port: 4000, url: 'http://127.0.0.1:4000/api/health', args: [path.join(root, 'node_modules/tsx/dist/cli.mjs'), 'backend/src/server.ts'], env: { PORT: '4000' } },
  { name: 'frontend', port: 3000, url: 'http://127.0.0.1:3000/', args: [path.join(root, 'node_modules/vite/bin/vite.js'), '--port=3000', '--host=0.0.0.0'], env: {} }
];
const children = [];

function canBind(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => server.close(() => resolve(true)));
  });
}

async function assertPortsAvailable() {
  for (const service of services) {
    try {
      await canBind(service.port);
    } catch {
      throw new Error(`Port ${service.port} is already occupied; refusing to reuse an unknown ${service.name} process. Stop the existing project dev services, then rerun npm run dev:full.`);
    }
  }
}

function start(service) {
  const child = spawn(node, service.args, {
    cwd: root,
    env: { ...process.env, ...service.env },
    stdio: 'inherit',
    windowsHide: true
  });
  children.push(child);
  child.on('error', error => {
    console.error(`[${service.name}] failed to start: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`[${service.name}] exited (${signal || code}); stopping the other service.`);
      stop(code || 1);
    }
  });
  return child;
}

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 500).unref();
}

async function waitForService(service, validate) {
  const deadline = Date.now() + 20_000;
  let lastError;
  while (Date.now() < deadline) {
    if (stopping) throw new Error('Startup interrupted.');
    try {
      const response = await fetch(service.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      validate(body);
      console.log(`[${service.name}] ready at ${service.url}`);
      return body;
    } catch (error) {
      lastError = error;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
  throw new Error(`${service.name} did not become ready: ${lastError?.message || 'timeout'}`);
}

async function waitForFrontend(service) {
  const deadline = Date.now() + 20_000;
  let lastError;
  while (Date.now() < deadline) {
    if (stopping) throw new Error('Startup interrupted.');
    try {
      const response = await fetch(service.url);
      if (!response.ok || !(response.headers.get('content-type') || '').includes('text/html')) {
        throw new Error(`unexpected frontend response (${response.status})`);
      }
      console.log(`[${service.name}] ready at ${service.url}`);
      return;
    } catch (error) {
      lastError = error;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
  throw new Error(`${service.name} did not become ready: ${lastError?.message || 'timeout'}`);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

try {
  await assertPortsAvailable();
  const backend = services[0];
  const frontend = services[1];
  start(backend);
  const health = await waitForService(backend, body => {
    if (body.backend_entry !== 'backend/src/server.ts') throw new Error('health response does not identify the current checked-in backend');
    if (body.resume_parser !== 'backend/src/resumeParser.ts') throw new Error('health response does not identify the current resume parser');
    if (body.model_version !== 'arya-synthetic-demo-2026.10-v1') throw new Error(`unexpected model version: ${body.model_version}`);
  });
  start(frontend);
  await waitForFrontend(frontend);
  console.log(`[backend] current source confirmed; parser=${health.resume_parser}; storage=${health.storage}; model=${health.model_version}`);
  console.log('Press Ctrl+C to stop both services.');
} catch (error) {
  console.error(`[dev:full] ${error.message}`);
  stop(1);
}
