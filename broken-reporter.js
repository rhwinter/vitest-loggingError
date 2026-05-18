// Simulate exactly what the VSCode Vitest extension does to vitest reporters.
//
// In vitest.explorer-1.50.4 (and current main), the worker bootstrapper runs:
//
//     p.reporters.forEach(e => {
//         e instanceof Z || (e.onUserConsoleLog = void 0)
//     });
//
// (`Z` / `kn` is the extension's own RPC reporter class.) The intent is to
// stop the default reporter from echoing console output to the terminal,
// since the extension shows logs through its own UI channel. But the
// extension does this by assigning `undefined` as an INSTANCE property,
// which shadows the inherited `BaseReporter.prototype.onUserConsoleLog`.
//
// Vitest's BaseReporter.logFailedTask then crashes when:
//   - silent: 'passed-only' is set, and
//   - a failing test has captured console output (task.logs non-empty)
//
// because it calls `this.onUserConsoleLog(log, "failed")` unguarded.

import { DefaultReporter } from 'vitest/reporters';

class ExtensionShadowedReporter extends DefaultReporter {}

// This is the exact mutation pattern the VSCode extension uses.
// We export the configured instance directly so the config can register it.
const reporter = new ExtensionShadowedReporter();
reporter.onUserConsoleLog = undefined;

export default reporter;
