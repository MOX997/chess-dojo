/**
 * Prints the moment of the last change to the app itself, in seconds. The website and the APK are
 * built apart, and phones compare the two numbers to know which is newer. A change to the docs or
 * the workflows alone keeps the number, so phones do not download anything for it.
 */
import { execFileSync } from 'node:child_process';

const times = execFileSync('git', ['log', '--format=%ct', '--', 'src', 'public', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .map(Number);
if (!times.length) throw new Error('No history found: check the repository out with its commits.');
console.log(Math.max(...times));
