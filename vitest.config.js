import { defineConfig } from 'vitest/config';

// The bug surfaces when:
//   - silent: 'passed-only' is set
//   - vitest is running with `projects` (workspace mode), which routes events
//     through an extra Proxy/dispatcher layer
//   - a test fails AND that failing test has captured console output
export default defineConfig({
    test: {
        silent: 'passed-only',
        projects: [
            {
                test: {
                    name: 'repro',
                    include: ['repro.test.js'],
                },
            },
        ],
    },
});
