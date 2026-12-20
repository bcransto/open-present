/**
 * Runs the MCP server's service command, `mcp/service.ts`, on this Mac:
 *
 *   npm run mcp:service -- update | install ... | start | stop | restart | status | uninstall
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { UsageError } from '../cli/engine.ts';
import { service } from './service.ts';

service(process.argv.slice(2), {
  home: homedir(),
  uid: process.getuid!(),
  node: process.execPath,
  out: (line) => console.log(line),
  wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  run: (program, args, cwd) =>
    new Promise((done) => {
      const child = spawn(program, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
      let [out, err] = ['', ''];
      child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
      child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
      // A program that is not there is said as one that failed, with why.
      child.on('error', (error) => done({ code: 127, out, err: error.message }));
      child.on('close', (code) => done({ code: code ?? 1, out, err }));
    }),
}).catch((error: unknown) => {
  console.error(error instanceof UsageError ? error.message : error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exitCode = 1;
});
