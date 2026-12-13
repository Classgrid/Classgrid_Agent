import test from 'node:test';
import assert from 'node:assert/strict';
import {hiddenStepText, wrapDesktopMemory, recordChatStep} from '../src/utils/hidden-step-text.js';
function turn() {
    const keeper = hiddenStepText();
    let shown = '';
    const handlers = Object.fromEntries(['save','read','search','delete'].map(action => [action+'_memory', () => action]));
    wrapDesktopMemory(handlers, keeper);
    return {handlers, write(text) { shown += text; keeper.wrote(text); },
        step(name, quiet) { recordChatStep(keeper, name, {quiet}, false); },
        finish(last) { return keeper.finish(last, shown); }};
}
test('two desktop saves and empty last round preserve both paragraphs once', () => {
    const t = turn();
    for (const text of ['Part one.', 'Part two.']) { t.write(text); t.handlers.save_memory({}); }
    for (const last of [null, '', undefined]) assert.equal(t.finish(last), 'Part one.\n\nPart two.');
    t.write('Tail'); assert.equal(t.finish(null), 'Part one.\n\nPart two.\n\nTail');
    assert.equal(t.finish('[RATE_LIMITED]'), '[RATE_LIMITED]');
});
test('visible step, then a save, then a silent end keeps everything that was on the screen', () => {
    const t = turn();
    t.write('Full answer.'); t.step('execute_terminal_command');
    t.write('Saved.'); t.handlers.save_memory({});
    assert.equal(t.finish(null), 'Full answer.\n\nSaved.');
    // with a last round, text before the visible step is still working talk
    assert.equal(t.finish('End.'), 'Saved.\n\nEnd.');
});
test('silent end with no hidden step returns what was shown, unchanged', () => {
    const t = turn();
    t.write('A.'); t.step('execute_terminal_command'); t.write('B.');
    assert.equal(t.finish(null), 'A.B.');
    assert.equal(hiddenStepText().finish(null, undefined), null);
});
for (const action of ['save','read','search','delete']) test(action+' memory handler with visible work and quiet skill', () => {
    const t = turn(); t.write('Checking'); t.step('execute_terminal_command');
    t.write('A'); assert.equal(t.handlers[action+'_memory']({}), action);
    t.write('B'); t.step('create_skill', true); t.write('C');
    assert.equal(t.finish('C'), 'A\n\nB\n\nC');
    t.step('create_skill', false); t.write('Done'); assert.equal(t.finish('Done'), 'Done');
});
