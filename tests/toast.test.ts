import assert from 'node:assert/strict';
import test from 'node:test';
import { toast, useToast } from '../src/lib/toast';

test('a message shows, a newer one replaces it, and the old timer cannot close the new one', async () => {
  toast('first', undefined, 30);
  const a = useToast.getState().current!.id;
  toast('second', { label: 'ביטול', run: () => {} }, 200);
  const b = useToast.getState().current!;
  assert.notEqual(a, b.id);
  assert.equal(b.text, 'second');
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(useToast.getState().current?.id, b.id, 'the first timer is gone');
  useToast.getState().hide(a);
  assert.equal(useToast.getState().current?.id, b.id, 'hiding an old id leaves the new message');
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(useToast.getState().current, null);
});

test('the undo button runs once and the message goes', () => {
  let ran = 0;
  toast('x', { label: 'ביטול', run: () => ran++ }, 5000);
  const t = useToast.getState().current!;
  t.action!.run();
  useToast.getState().hide(t.id);
  assert.equal(ran, 1);
  assert.equal(useToast.getState().current, null);
});
