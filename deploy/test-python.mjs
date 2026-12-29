import { spawn } from 'node:child_process';

const executable = process.env.PYTHON_EXEC ?? (process.platform === 'win32' ? 'python' : 'python3');
const child = spawn(executable, ['-m', 'unittest', 'discover', '-s', 'motor-service', '-v'], { stdio: 'inherit' });
child.once('error', error => { console.error(error.message); process.exitCode = 1; });
child.once('exit', code => { process.exitCode = code ?? 1; });