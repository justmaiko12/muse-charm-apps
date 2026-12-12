import { spawnSync } from 'node:child_process';

const python = process.platform === 'win32' ? 'python' : 'python3';
const result = spawnSync(python, ['tools/check.py'], { stdio: 'inherit' });
if (result.error) console.error('Cannot run the calibration gate:', result.error.message);
process.exitCode = result.status ?? 1;
