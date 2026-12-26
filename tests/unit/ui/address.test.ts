import { describe, expect, it } from 'vitest';
import { asksForNewLesson, withoutNewLesson } from '../../../src/ui/address';

describe('the app’s own address, asking for a new lesson', () => {
  it('asks for one with ?new, whatever else is there and whatever it is given', () => {
    for (const search of ['?new', '?new=', '?new=1', '?a=1&new', '?new&a=1']) expect(asksForNewLesson(search), search).toBe(true);
  });

  it('asks for none otherwise, so the plain address is as it was', () => {
    for (const search of ['', '?', '?a=new', '?newer', '?New', '?drive_id=new']) expect(asksForNewLesson(search), search).toBe(false);
  });

  it('is left without the asking, and with anything else it had', () => {
    expect(withoutNewLesson('?new')).toBe('');
    expect(withoutNewLesson('?new=1&new')).toBe('');
    expect(withoutNewLesson('?a=1&new&b=2')).toBe('?a=1&b=2');
  });
});
