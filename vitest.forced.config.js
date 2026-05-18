import { defineConfig } from 'vitest/config';
import BrokenReporter from './broken-reporter.js';

// Forced repro: prove the call site at base.ts logFailedTask is unguarded.
//
// We register a reporter whose `onUserConsoleLog` is undefined on the
// instance, while leaving the inherited `logFailedTask` intact. When a
// failing test has captured console output and silent === 'passed-only',
// the unguarded `this.onUserConsoleLog(log, "failed")` call throws.
export default defineConfig({
    test: {
        silent: 'passed-only',
        reporters: [new BrokenReporter()],
    },
});
