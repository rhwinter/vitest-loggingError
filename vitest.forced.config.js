import { defineConfig } from 'vitest/config';
import brokenReporter from './broken-reporter.js';

// Forced reproduction of the crash observed when running daphne's tests via
// the VSCode Vitest extension. The reporter passed in is a DefaultReporter
// instance with `onUserConsoleLog` explicitly set to `undefined` — the exact
// mutation the extension performs on every non-own reporter at worker init.
export default defineConfig({
    test: {
        silent: 'passed-only',
        reporters: [brokenReporter],
    },
});
