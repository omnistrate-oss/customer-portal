import { test, type TestInfo } from "@playwright/test";

const startTimes = new WeakMap<TestInfo, number>();

// The HAR fixture calls this as each test starts. Playwright's test timeout covers the test's fixtures, beforeEach
// hooks and body, which all run after it; beforeAll hooks and worker fixtures have their own timeouts.
export const markTestStart = (testInfo: TestInfo) => {
  startTimes.set(testInfo, Date.now());
};

// Milliseconds left before the running test times out; Infinity when it has no timeout.
export const testTimeLeft = () => {
  const testInfo = test.info();
  if (!testInfo.timeout) return Infinity;
  return testInfo.timeout - (Date.now() - (startTimes.get(testInfo) ?? Date.now()));
};
