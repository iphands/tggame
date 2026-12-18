import { afterAll, describe, expect, it } from 'vitest';
import { h } from '../src/client/dom.js';
import { howto } from '../src/party/lobby.js';

/**
 * The slice of the DOM `h()` touches: createElement, append, a class name, and the Node class its
 * instanceof asks about. Enough to build a list and read it back; no layout, and none needed —
 * the contract this test holds is structural.
 */
class FakeNode {}
class FakeElement extends FakeNode {
  readonly childNodes: (FakeElement | string)[] = [];
  className = '';
  constructor(readonly tagName: string) {
    super();
  }
  get children(): FakeElement[] {
    return this.childNodes.filter((c): c is FakeElement => c instanceof FakeElement);
  }
  append(...kids: (FakeElement | string)[]): void {
    this.childNodes.push(...kids);
  }
}
let savedDom: [unknown, unknown] | undefined;
const fakeDom = (): void => {
  const g = globalThis as unknown as Record<string, unknown>;
  savedDom ??= [g.Node, g.document];
  g.Node = FakeNode;
  g.document = { createElement: (tag: string): FakeElement => new FakeElement(tag) };
};
afterAll(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  if (savedDom) [g.Node, g.document] = savedDom;
});

describe('howto', () => {
  it('gives every step one li, and every li exactly one element child', () => {
    fakeDom();
    const ol = howto(['Shove everybody else ', h('b', null, 'past the rim'), '. Last one in the ring wins the round.'], 'A lone step.');
    expect(ol.tagName).toBe('ol');
    expect(ol.className).toBe('howto');
    expect(ol.children.length).toBe(2);
    for (const li of ol.children) {
      expect(li.tagName).toBe('li');
      // party.css lays an li out as a two-column grid and makes every child of it — text runs
      // included — its own item: a second child would land alone in the 26px number column and
      // wrap one word per line. One span per li is what keeps the rules readable.
      expect(li.children.length).toBe(1);
      expect(li.children[0].tagName).toBe('span');
    }
  });

  it('keeps a mixed step in order inside that one span', () => {
    fakeDom();
    const bold = h('b', null, 'starts closing');
    const ol = howto(['The ring ', bold, ' after a while, and it will not wait for you.']);
    expect(ol.children[0].children[0].childNodes).toEqual(['The ring ', bold, ' after a while, and it will not wait for you.']);
  });

  it('skips a step that was not decided rather than numbering it', () => {
    fakeDom();
    const ol = howto(['always here'], false && ['never written'], [], ['also here']);
    expect(ol.children.length).toBe(2);
  });
});