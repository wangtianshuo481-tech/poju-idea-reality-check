import assert from 'node:assert/strict';
import '../b34/ts-hooks.mjs';
import { shouldSubmitComposer } from '../../lib/unified/composer-shortcut.ts';

// Plain Enter belongs to the multiline field. In particular an IME may report
// the final Enter as 229 even when isComposing has already changed to false.
const examples = [
  ['Ctrl+Enter submits', { ctrlKey: true }, true],
  ['Command+Enter submits', { metaKey: true }, true],
  ['plain Enter inserts a newline', {}, false],
  ['Shift+Enter inserts a newline', { shiftKey: true }, false],
  ['Ctrl+Shift+Enter preserves the modified keystroke', { ctrlKey: true, shiftKey: true }, false],
  ['Option+Command+Enter preserves the modified keystroke', { metaKey: true, altKey: true }, false],
  ['held shortcut does not submit a second time', { ctrlKey: true, repeat: true }, false],
  ['an already handled event does not submit', { ctrlKey: true, defaultPrevented: true }, false],
  ['non-Enter keys do not submit', { key: 'a', ctrlKey: true }, false],
  ['native composing events cannot submit', { ctrlKey: true, isComposing: true }, false],
  ['React composing events cannot submit', { metaKey: true, nativeEvent: { isComposing: true } }, false],
  ['legacy native composition cannot submit', { ctrlKey: true, keyCode: 229 }, false],
  ['legacy React composition cannot submit', { metaKey: true, nativeEvent: { keyCode: 229 } }, false],
  ['React-completed ordinary Enter is still eligible', { metaKey: true, nativeEvent: { isComposing: false, keyCode: 13 } }, true],
];
for (const [description, properties, expected] of examples) {
  const keyboardEvent = {key: 'Enter', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, ...properties};
  assert.equal(shouldSubmitComposer(keyboardEvent), expected, description);
}
console.log(`${examples.length} composer shortcut cases passed`);
