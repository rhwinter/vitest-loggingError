import { test, expect } from 'vitest';

test('failing test with console output → unguarded call crashes', () => {
    console.log('this line should be replayed under the failure banner');
    expect(1).toBe(2);
});
