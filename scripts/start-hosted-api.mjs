import { spawn } from 'node:child_process';

const processes = ['server', 'worker'].map((entry) =>
  spawn(process.execPath, [`apps/api/dist/${entry}.js`], { stdio: 'inherit' }),
);
let stopping = false;

function stop(status) {
  if (stopping) return;
  stopping = true;
  process.exitCode = status;
  for (const child of processes) {
    if (child.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  }
}

for (const child of processes) {
  // The service must restart if either process exits on its own.
  child.once('exit', (code) => stop(code || 1));
  child.once('error', (error) => {
    process.stderr.write(`Cannot start FrameRoom process: ${error.message}\n`);
    stop(1);
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
