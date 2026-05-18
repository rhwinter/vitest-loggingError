# Vitest bug: `silent: 'passed-only'` crashes the reporter when a failed test has captured console output

## TL;DR

When `silent: 'passed-only'` is configured and a failing test has at least one
entry in `task.logs` (i.e. it called `console.log` / `console.error` / etc.
before failing), the inherited `BaseReporter.logFailedTask` calls
`this.onUserConsoleLog(log, "failed")` **without guarding that the method is
defined on the receiver**. If `this.onUserConsoleLog` is undefined on the
reporter instance for any reason, the call throws
`TypeError: this.onUserConsoleLog is not a function`, which the dispatcher
catches and emits as `Unhandled Reporter Error`. The captured logs that
`silent: 'passed-only'` is supposed to replay are silently dropped.

## Versions

Reproduced on `vitest@4.0.18` and `vitest@4.1.6`. The buggy code path is
identical in both versions and is also present on `main` (5.0.0-beta.2) at the
same line of `packages/vitest/src/node/reporters/base.ts`.

This repo pins `vitest@4.1.6`.

## Quick start

```sh
npm install
npm run repro:forced   # deterministic reproduction — always crashes
npm test               # natural reproduction — exercises the same code path
```

## The bug

`packages/vitest/src/node/reporters/base.ts` → `logFailedTask`
(in the installed dist: `node_modules/vitest/dist/chunks/index.UpGiHP7g.js:2238-2240`):

```js
logFailedTask(task) {
    if (this.silent === "passed-only")
        for (const log of task.logs || [])
            this.onUserConsoleLog(log, "failed");
}
```

The call to `this.onUserConsoleLog` is unguarded. The method is defined on
`BaseReporter.prototype`, and `logFailedTask` is invoked via:

- `BaseReporter.onTestCaseResult`  → `logFailedTask` on failed test cases
- `BaseReporter.onTestSuiteResult` → `logFailedTask` on failed suites
- `BaseReporter.onTestModuleEnd`   → `logFailedTask` on failed modules

If anything in the prototype chain (a subclass, a registered peer reporter, an
instance with a shadowing field) leaves `this.onUserConsoleLog` undefined at
the moment `logFailedTask` runs, the call site throws.

## Reproductions

### 1. Forced (deterministic) — `npm run repro:forced`

[broken-reporter.js](broken-reporter.js) defines a tiny reporter that extends
`DefaultReporter` and shadows `onUserConsoleLog` with `undefined` on the
instance. It does **not** override `logFailedTask`, so the inherited (buggy)
method runs against `this` with the shadowed field.

```js
import { DefaultReporter } from 'vitest/reporters';

export default class BrokenReporter extends DefaultReporter {
    onUserConsoleLog = undefined;
}
```

[vitest.forced.config.js](vitest.forced.config.js) registers it as the sole
reporter with `silent: 'passed-only'`. [forced-repro.test.js](forced-repro.test.js)
contains one failing test that logs before its assertion.

Actual output (truncated):

```
⎯⎯ Unhandled Reporter Error ⎯⎯
TypeError: this.onUserConsoleLog is not a function
 ❯ BrokenReporter.logFailedTask node_modules/vitest/dist/chunks/index.UpGiHP7g.js:2239:78
 ❯ BrokenReporter.onTestCaseResult node_modules/vitest/dist/chunks/index.UpGiHP7g.js:2229:50
 ❯ BrokenReporter.onTestCaseResult node_modules/vitest/dist/chunks/index.UpGiHP7g.js:3123:9
 ❯ Vitest.report  node_modules/vitest/dist/chunks/cli-api.B5majYba.js:13968:36
 ❯ TestRun.reportEvent node_modules/vitest/dist/chunks/cli-api.B5majYba.js:12653:85
 ❯ TestRun.updated     node_modules/vitest/dist/chunks/cli-api.B5majYba.js:12577:54
 ❯ Proxy.onTaskUpdate  node_modules/vitest/dist/chunks/cli-api.B5majYba.js:2725:9
```

This is a frame-for-frame match (modulo the reporter class name) of the stack
observed in our project. The forced repro proves the call site is structurally
unsafe.

### 2. Natural — `npm test`

[repro.test.js](repro.test.js) + [vitest.config.js](vitest.config.js) cover the
documented trigger conditions:

1. `test.silent === 'passed-only'` is set.
2. A test transitions to `failed`.
3. The failing test has at least one entry in `task.logs` (it called
   `console.log` / `console.error` etc. via the captured streams).

All three conditions hold when running `npm test`. In our project this
combination crashes the default reporter consistently. The crash is not
guaranteed to occur in every environment with the bare default reporter —
because the natural failure mode requires `this.onUserConsoleLog` to actually
be undefined on the receiver, which seems to depend on which reporters and
proxies are registered in the dispatch chain (we noted `Proxy.onTaskUpdate` in
our stack trace, hinting at the workspace/projects dispatcher proxy).

The forced repro above is the deterministic proof; the natural repro
demonstrates the trigger surface.

## Why we suspect a prototype-chain / dispatch issue

In our project the crashing instance was reported as `DefaultReporter` (which
extends `BaseReporter` and therefore inherits `onUserConsoleLog`). Both
`logFailedTask` and `onUserConsoleLog` are defined on the same
`BaseReporter.prototype`. For `this.onUserConsoleLog` to be undefined while
`this.logFailedTask` is defined, something must be selectively shadowing
`onUserConsoleLog` on the receiver — most likely a peer reporter or wrapper
that exposes `logFailedTask` (via inheritance) but not `onUserConsoleLog`,
combined with the reporter dispatcher in `cli-api`:

```js
this.reporters.map(r => r[name]?.(...args))
```

A `Proxy.onTaskUpdate` frame appears in our stack, consistent with a workspace
mode dispatch layer.

We did not pin down the exact mechanism that drops `onUserConsoleLog` on the
production receiver. The forced repro shows that the bare code path is unsafe
regardless of mechanism.

## Proposed fixes

Order from most to least preferred:

1. **Route the replay through the existing event broadcast.** Instead of
   calling `this.onUserConsoleLog(log, "failed")` (which targets a single
   reporter), emit the log via the same `vitest.report("onUserConsoleLog", log)`
   path that originally produces these events. This preserves the
   "captured-logs-on-failure" semantic of `passed-only` and avoids the
   prototype-chain assumption entirely.

2. **Document `onUserConsoleLog` as a required method on any reporter that
   could be the receiver of `logFailedTask`,** and make the registration path
   guarantee it. If `BaseReporter` is the contract holder, ensure the receiver
   really is a `BaseReporter` subclass with the method intact.

3. **Guard the call:** `this.onUserConsoleLog?.(log, "failed")`. This stops
   the crash but silently drops the logs — strictly worse than the current
   crash for end users, because they lose diagnostic output without warning.
   Only acceptable if (1) is also implemented as the actual log delivery
   mechanism.

## Workaround currently in use

A yarn patch on `dist/chunks/index.UpGiHP7g.js` replaces `logFailedTask` with:

```js
logFailedTask(task) {
    if (this.silent !== "passed-only") return;
    if (process.env.VITEST_VSCODE === "true") return;
    for (const log of task.logs || []) {
        if (typeof this.onUserConsoleLog === "function") {
            this.onUserConsoleLog(log, "failed");
        } else if (this.ctx && this.ctx.logger) {
            const stream = log.type === "stdout"
                ? this.ctx.logger.outputStream
                : this.ctx.logger.errorStream;
            const taskName = log.taskId && this.ctx.state
                ? (this.ctx.state.idMap.get(log.taskId)?.name || log.taskId)
                : "unknown test";
            stream.write(`${log.type} | ${taskName}\n${log.content}\n`);
        }
    }
}
```

The `typeof === "function"` guard alone stops the crash; the fallback
preserves the "show captured logs on failure" semantic. The
`VITEST_VSCODE === "true"` check is project-specific — the VSCode Vitest
extension displays captured logs through its own UI, so a replay would
duplicate them.

## Impact in our project

The bug was invisible for ~7 weeks of using `silent: 'passed-only'` because
failing tests didn't happen to attach logs. Once a test that uses
`console.log` to print diff diagnostics inside the assertion path started
failing, every failure crashed the reporter, suppressing exactly the
diagnostic output `passed-only` exists to surface.
