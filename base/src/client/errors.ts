/**
 * Words for a caught error: what threw, and the first line of its stack. An error caught in the
 * page is never masked — unlike the one-liner an engine reports for one that escapes — so this is
 * how a throw in a handler, a message or a frame becomes a name you can read.
 */
export function describeThrow(e: unknown): { msg: string; where: string } {
  const err = e instanceof Error ? e : undefined;
  const msg = err ? err.message : String(e);
  const where =
    err && err.stack
      ? ' @ ' +
        String(err.stack)
          .split('\n')
          .slice(1, 2)
          .map((l) => l.trim().replace(/^at\s*/, ''))
          .join('')
      : '';
  return { msg, where };
}

/** Reports a caught error through the page's own reporter: its log, and the server's in debug mode. */
export function reportThrow(e: unknown, label: string): void {
  const { msg, where } = describeThrow(e);
  console.error(e);
  const w = typeof window === 'undefined' ? undefined : (window as unknown as { reportPageError?: (text: string) => void });
  w?.reportPageError?.(`${label}: ${msg}${where}`);
}