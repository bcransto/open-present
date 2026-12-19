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
  return { keeper: new EngineKeeper(start, 60, (line) => log.push(line)), counts, log };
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
