import assert from "node:assert/strict";
import test from "node:test";
import { voucherPageSlices } from "../src/utils/voucherPagination.ts";

const section = (top, bottom, breaks = [], lineBreaks = []) => ({ top, bottom, breaks, lineBreaks });

test("an inclusions section that fits on a page moves together without overlapping pages", () => {
  const sections = [section(20, 760), section(784, 1120), section(1144, 1550)];

  assert.deepEqual(voucherPageSlices(1550, 1000, sections), [
    { top: 0, bottom: 784 },
    { top: 784, bottom: 1550 },
  ]);
});

test("long inclusions continue at an item boundary and cover the entire content once", () => {
  const sections = [section(20, 650), section(680, 2250, [2100, 1720, 1400, 930, 800]), section(2270, 2440)];

  assert.deepEqual(voucherPageSlices(2440, 1000, sections), [
    { top: 0, bottom: 930 },
    { top: 930, bottom: 1720 },
    { top: 1720, bottom: 2440 },
  ]);
});

test("an oversized paragraph can continue at a text line", () => {
  assert.deepEqual(voucherPageSlices(1350, 1000, [section(20, 1350, [], [1250, 980, 960])]), [
    { top: 0, bottom: 980 },
    { top: 980, bottom: 1350 },
  ]);
});

test("content that fits on one page produces no trailing page", () => {
  assert.deepEqual(voucherPageSlices(1000, 1000, [section(20, 1000)]), [{ top: 0, bottom: 1000 }]);
});
