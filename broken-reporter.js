// A minimal reporter that demonstrates the unguarded `this.onUserConsoleLog`
// call site in BaseReporter.logFailedTask is structurally unsafe.
//
// We import the real DefaultReporter, then create a subclass whose prototype
// shadows `onUserConsoleLog` with `undefined`. This simulates the failure
// mode the user saw in their project: a registered reporter that, for any
// reason, doesn't have `onUserConsoleLog` resolvable on `this` at the time
// the inherited `logFailedTask` runs.
//
// The DefaultReporter still has `logFailedTask` (inherited from BaseReporter).
// When `onTestCaseResult` fires for the failing test, it calls
// `this.logFailedTask(task)`, which runs:
//
//     if (this.silent === "passed-only")
//         for (const log of task.logs || []) this.onUserConsoleLog(log, "failed");
//
// Since `this.onUserConsoleLog` is undefined on this instance, the call site
// throws `TypeError: this.onUserConsoleLog is not a function` — which the
// reporter dispatcher catches and prints as "Unhandled Reporter Error".

import { DefaultReporter } from 'vitest/reporters';

export default class BrokenReporter extends DefaultReporter {
    // Shadow the inherited method with `undefined`. The unguarded call site
    // does `this.onUserConsoleLog(...)`, which throws when this is undefined.
    onUserConsoleLog = undefined;
}
