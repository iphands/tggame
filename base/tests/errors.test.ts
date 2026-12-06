import { describe, it, expect, vi, afterEach } from 'vitest';
import { describeThrow, reportThrow } from '../src/client/errors.js';

describe('reportThrow', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('says what threw, and where, through the page reporter', () => {
    const reported: string[] = [];
    vi.stubGlobal('window', { reportPageError: (t: string) => reported.push(t) });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reportThrow(new Error('boom'), 'msg state');
    expect(reported[0]).toContain('msg state: boom');
    expect(reported[0]).toContain('@'); // the first stack line, minus its "at"
  });

  it('handles a throw that is not an Error', () => {
    const reported: string[] = [];
    vi.stubGlobal('window', { reportPageError: (t: string) => reported.push(t) });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reportThrow('just a string', 'frame');
    expect(reported).toEqual(['frame: just a string']);
  });

  it('does not need a window at all', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => reportThrow(new Error('boom'), 'label')).not.toThrow();
  });
});

describe('describeThrow', () => {
  it('separates the message from the first stack line', () => {
    const e = new Error('boom');
    const { msg, where } = describeThrow(e);
    expect(msg).toBe('boom');
    expect(where.startsWith(' @ ')).toBe(true);
    expect(where).not.toContain('boom');
  });

  it('has no place for a throw without a stack', () => {
    expect(describeThrow('plain').where).toBe('');
  });
});