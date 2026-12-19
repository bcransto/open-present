/**
 * A request's body, read and looked over before anything else is done with
 * it: by the MCP library, the checks of each tool's shape, or the engine.
 *
 * Each of those goes into what it is sent by calling itself, one level for
 * each level of nesting, and enough levels run out of room on the stack, or
 * take long enough to hang the engine. What is in a list is gone through one
 * by one too, so a long list makes long work. So how deep and how long are
 * bounded here, where the body is gone through without calling itself.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import type { IncomingMessage } from 'node:http';

/**
 * The deepest a request may be nested. No tool takes anything nested more
 * than a few levels, and the request wraps what a tool takes in three more:
 * this leaves room enough, and is far from where anything runs short.
 */
export const DEEPEST = 32;

/** Why a request was turned away, said plainly, with the HTTP status to answer it with. */
export class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** A request whose connection closed before all of it came: whoever sent it has gone, which is no fault. */
export class Gone extends Error {}

/**
 * Reads a request's body as JSON, and gives back what it is, unless it is
 * too large, is not JSON, is nested too deep, has a list or a set of
 * fields longer than `longest`, has a field called `__proto__`, or is a
 * list of messages rather than one.
 */
export async function readRequest(request: IncomingMessage, largest: number, longest: number): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  try {
    for await (const part of request as AsyncIterable<Buffer>) {
      size += part.length;
      // Read no further, as what is not kept is not counted.
      if (size > largest) throw new Refused(413, `The request is too large: it can be at most ${largest} bytes.`);
      parts.push(part);
    }
  } catch (error) {
    if (error instanceof Refused) throw error;
    // A request stops coming only when its connection does.
    throw new Gone();
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new Refused(400, 'The request is not JSON.');
  }
  // A list of messages in one request, a batch, is no longer in the protocol (it was taken out in its
  // revision of 18 June 2025), and each call in one would take a place in the queue of its own.
  if (Array.isArray(body)) throw new Refused(400, 'The server takes one message to a request, not a list of them.');
  // Gone through with a list of what is still to look at, rather than by calling itself.
  const waiting: Array<[value: unknown, depth: number]> = [[body, 1]];
  while (waiting.length > 0) {
    const [value, depth] = waiting.pop()!;
    if (typeof value !== 'object' || value === null) continue;
    if (depth > DEEPEST) throw new Refused(400, `The request is nested more than ${DEEPEST} deep, and nothing a tool takes is nested so far.`);
    // JSON makes it a field like any other, but much else takes it as what the object is made from,
    // and the library drops it unsaid. No tool takes one, so it is refused before it can be either.
    if (Object.hasOwn(value, '__proto__')) throw new Refused(400, 'The request has a field called __proto__, and nothing a tool takes has one.');
    const inside = Array.isArray(value) ? value : Object.values(value);
    if (inside.length > longest) throw new Refused(400, `The request has a list of ${inside.length}, and no list in one may have more than ${longest}.`);
    for (const each of inside) waiting.push([each, depth + 1]);
  }
  return body;
}
