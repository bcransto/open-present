/**
 * Starts an engine for a program that handles a signal to end itself, says
 * which process its Chrome is, and on that signal closes the engine and says
 * so. Run as a program of its own, which ends once the engine has left
 * nothing running.
 */
import { startEngine } from '../../../cli/engine.ts';
import { chromesStartedBy } from './chrome.ts';

const engine = await startEngine({ endsOnSignal: false });
process.on('SIGTERM', () => {
  void engine.close().then(() => console.log('closed'));
});
console.log(chromesStartedBy(process.pid).join(' '));
