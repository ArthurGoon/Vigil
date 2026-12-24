/**
 * The clock of the demo. build.mjs swaps every `Date` of the product code by
 * this one, so a whole night of checks can run in seconds with the real rules.
 * With no time set it is the ordinary clock.
 */
const RealDate = globalThis.Date;
let current: number | null = null;

export function setClock(time: number | null): void {
  current = time;
}

class DemoDate extends RealDate {
  constructor(...args: [] | [string | number | Date]) {
    if (args.length) super(...args);
    else super(current ?? RealDate.now());
  }

  static override now(): number {
    return current ?? RealDate.now();
  }
}

export { DemoDate as Date };
