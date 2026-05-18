import { test, expect } from 'vitest';

// Bug conditions (all three must be true to crash the reporter):
//   1. test.silent === 'passed-only' in vitest.config.js
//   2. test transitions to failed
//   3. the failing test has at least one entry in task.logs
//      (i.e. it called console.log / console.error / etc. before failing)

test('failing test with console output → reporter crashes', () => {
    // Any console call routed through vitest's stdout/stderr capture is enough
    // to attach a log entry to the task. Tests that log nothing don't trip the bug.
    console.log('this line should be replayed under the failure banner');
    expect(1).toBe(2);
});

// For contrast: a failing test with NO console output does not crash the reporter.
// Uncomment to see the difference — this one fails cleanly.
// test('failing test without console output → no crash', () => {
//     expect(1).toBe(2);
// });
