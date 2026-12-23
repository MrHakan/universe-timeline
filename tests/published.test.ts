import { expect, it } from 'vitest';
import { DEFAULTS, decodeRecipe, ENGINE_VERSION, Timeline } from '../src/sim/timeline';
import { hashText } from '../src/sim/rng';

/**
 * Links that people have shared must keep telling the same story. If this fails, the simulation has changed:
 * either undo that, or raise ENGINE_VERSION on purpose and record the new values.
 */
const fingerprint = (t: Timeline): string => hashText(JSON.stringify([t.log, [...t.now.owner], [...t.now.pop], t.now.name])).toString(16);

it('tells the published histories word for word', () => {
  expect(ENGINE_VERSION).toBe(2);
  const plain = new Timeline({ settings: DEFAULTS, acts: [] });
  plain.advance(4000);
  const link = decodeRecipe('#seed=seed1&stars=260&civs=14&mood=volatile&acts=800.golden.1.-1_1200.nova.-1.20&v=2')!;
  const changed = new Timeline(link.recipe);
  changed.advance(2400);
  expect({ plain: fingerprint(plain), changed: fingerprint(changed) }).toMatchInlineSnapshot(`
    {
      "changed": "2a9f4054",
      "plain": "5d19d0ac",
    }
  `);
});
