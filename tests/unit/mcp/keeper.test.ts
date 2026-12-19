import { describe, expect, it } from 'vitest';
import { PageFault, UsageError } from '../../../cli/engine.ts';
import type { Engine } from '../../../cli/engine.ts';
import { EngineKeeper } from '../../../mcp/keeper.ts';

/** A keeper of engines that do nothing but count how many were started and closed. */
function keeperOfStandIns() {
  const counts = { started: 0, closed: 0 };
  const log: string[] = [];
  const start = async (): Promise<Engine> => {
    counts.started += 1;
    return { close: async () => void (counts.closed += 1) } as unknown as Engine;
  };
  return { keeper: new EngineKeeper(start, { seconds: 60, waiting: 2 }, (line) => log.push(line)), counts, log };
}

describe('what goes wrong in the engine', () => {
  it('is asked again, of a new engine, when it is a fault that may have left the engine unfit', async () => {
    const { keeper, counts, log } = keeperOfStandIns();
    let asked = 0;
    const answer = await keeper.turn((ask) =>
      ask(async () => {
        asked += 1;
        if (asked === 1) throw new Error('Target page, context or browser has been closed');
        return 'answered';
      }),
    );
    expect(answer).toBe('answered');
    expect(asked).toBe(2);
    expect(counts.started).toBe(2);
    expect(log.join('\n')).toContain('is being replaced');
    await keeper.close();
  });

  // Each call has a page of its own, which is closed after it, so what one page threw leaves nothing
  // behind: the same steps would only fault again, and Chrome would be started anew for nothing.
  it('is neither asked again nor costs the engine when it is a fault of the page alone', async () => {
    const { keeper, counts, log } = keeperOfStandIns();
    let asked = 0;
    const fault = new PageFault("page.evaluate: TypeError: Cannot read properties of undefined (reading 'replace')");
    await expect(
      keeper.turn((ask) =>
        ask(async () => {
          asked += 1;
          throw fault;
        }),
      ),
    ).rejects.toBe(fault);
    expect(asked).toBe(1);
    expect(log).toEqual([]);
    expect(await keeper.turn((ask) => ask(async () => 'answered'))).toBe('answered');
    expect(counts).toEqual({ started: 1, closed: 0 });
    await keeper.close();
    expect(counts.closed).toBe(1);
  });

  it('is told to the caller at once, on the same engine, when it is the caller who got it wrong', async () => {
    const { keeper, counts } = keeperOfStandIns();
    await expect(keeper.turn((ask) => ask(async () => Promise.reject(new UsageError('There is no page 9.'))))).rejects.toThrow('There is no page 9.');
    expect(await keeper.turn((ask) => ask(async () => 'answered'))).toBe('answered');
    expect(counts.started).toBe(1);
    await keeper.close();
  });
});

/** A turn that has begun, and goes on until it is told to finish. */
async function oneRunning(keeper: EngineKeeper): Promise<{ running: Promise<string>; finish: () => void }> {
  let finish = (): void => undefined;
  let begun = (): void => undefined;
  const beginning = new Promise<void>((done) => (begun = done));
  const running = keeper.turn((ask) =>
    ask(
      () =>
        new Promise<string>((done) => {
          finish = () => done('first');
          begun();
        }),
    ),
  );
  await beginning;
  return { running, finish };
}

describe('the requests that wait their turn', () => {
  it('are no more than may wait at once, and one more is refused at once, in plain words', async () => {
    const { keeper } = keeperOfStandIns();
    const { running, finish } = await oneRunning(keeper);
    const waiting = [keeper.turn(async () => 'second'), keeper.turn(async () => 'third')];
    await expect(keeper.turn(async () => 'fourth')).rejects.toThrow('2 requests are waiting already, which is as many as may wait at once: ask again in a while.');
    await expect(keeper.turn(async () => 'fourth')).rejects.toBeInstanceOf(UsageError);
    finish();
    expect(await Promise.all([running, ...waiting])).toEqual(['first', 'second', 'third']);
    // With none waiting, there is room again.
    expect(await keeper.turn(async () => 'fourth')).toBe('fourth');
    await keeper.close();
  });

  it('are not done when whoever asked has gone before their turn came', async () => {
    const { keeper } = keeperOfStandIns();
    const { running, finish } = await oneRunning(keeper);
    const gone = new AbortController();
    let done = false;
    const waiting = keeper.turn(async () => {
      done = true;
    }, gone.signal);
    gone.abort();
    finish();
    await running;
    await expect(waiting).rejects.toThrow('Whoever asked for this had gone before its turn came, so it was not done.');
    expect(done).toBe(false);
    await keeper.close();
  });
});

describe('a keeper being closed', () => {
  it('finishes the turns it has given, gives no more, and starts no engine for one', async () => {
    const { keeper, counts } = keeperOfStandIns();
    const { running, finish } = await oneRunning(keeper);
    const taken = keeper.turn((ask) => ask(async () => 'taken'));
    const closing = keeper.close();
    await expect(keeper.turn((ask) => ask(async () => 'late'))).rejects.toThrow('The server is stopping, so this was not done.');
    finish();
    expect(await Promise.all([running, taken])).toEqual(['first', 'taken']);
    await closing;
    await expect(keeper.turn((ask) => ask(async () => 'later'))).rejects.toBeInstanceOf(UsageError);
    expect(counts).toEqual({ started: 1, closed: 1 });
  });
});
