import { expect, test } from "vitest";
import { toFailureDetail } from "../../../packages/contracts/failure-detail.ts";

test("control and direction characters cannot reach a terminal", () => {
  // Arrange
  const text = "boom\u001b[2J\nnext\u202e";

  // Act
  const detail = toFailureDetail(text);

  // Assert
  expect(detail).toBe("boom [2J next");
});

test("a long detail is cut without splitting a character", () => {
  // Arrange
  const text = "a".repeat(499) + "😀";

  // Act
  const detail = toFailureDetail(text);

  // Assert
  expect(detail).toBe("a".repeat(499));
});

test("a blank detail is omitted", () => {
  // Arrange
  const text = " \n ";

  // Act
  const detail = toFailureDetail(text);

  // Assert
  expect(detail).toBeUndefined();
});
