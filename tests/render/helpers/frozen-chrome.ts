/**
 * Starts an engine, stops its Chrome as a hang would, so that it answers
 * nothing, says which process that was, and closes the engine. Run as a
 * program of its own, which ends only once the engine has left nothing
 * running.
 */
import { startEngine } from '../../../cli/engine.ts';
import { chromesStartedBy } from './chrome.ts';

const engine = await startEngine();
const chromes = chromesStartedBy(process.pid);
if (chromes.length !== 1) throw new Error(`The engine's Chrome was not found: ${chromes.length} were.`);
process.kill(chromes[0]!, 'SIGSTOP');
console.log(chromes[0]);
await engine.close();
