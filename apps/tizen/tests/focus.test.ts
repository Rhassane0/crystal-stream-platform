import { test } from "node:test";
import assert from "node:assert/strict";
import { moveFocus } from "../src/platform.ts";
function target(left: number, top: number): HTMLElement {
  return {
    getBoundingClientRect: () => ({
      left,
      top,
      width: 100,
      height: 100,
      right: left + 100,
      bottom: top + 100,
    }),
    hasAttribute: () => false,
    getClientRects: () => [{}],
  } as unknown as HTMLElement;
}
test("D-pad chooses aligned targets using physical coordinates in both layout directions", () => {
  const center = target(200, 200),
    left = target(50, 200),
    right = target(350, 200),
    below = target(200, 350),
    diagonal = target(350, 350);
  const items = [center, left, right, below, diagonal];
  assert.equal(moveFocus(items, center, "ArrowLeft"), left);
  assert.equal(moveFocus(items, center, "ArrowRight"), right);
  assert.equal(moveFocus(items, center, "ArrowDown"), below);
  assert.equal(moveFocus(items, left, "ArrowLeft"), undefined);
});
