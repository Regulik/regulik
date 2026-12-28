import { expect, test } from "vitest";
import * as v from "valibot";
import {
  controlOrigin,
  isOriginAllowed,
  originUrl,
} from "../../../apps/control/src/shared/domain/origin.ts";

const control = "https://deploy.example.com";

test.for([
  { method: "GET", origin: control, allowed: true },
  { method: "POST", origin: control, allowed: true },
  { method: "GET", origin: null, allowed: true },
  { method: "HEAD", origin: null, allowed: true },
  { method: "POST", origin: null, allowed: false },
  { method: "PATCH", origin: null, allowed: false },
  {
    method: "GET",
    origin: "https://app.apps.deploy.example.com",
    allowed: false,
  },
  {
    method: "POST",
    origin: "https://app.apps.deploy.example.com",
    allowed: false,
  },
  { method: "POST", origin: "null", allowed: false },
  { method: "POST", origin: "", allowed: false },
])(
  "$method with Origin $origin is allowed: $allowed",
  ({ method, origin, allowed }) => {
    // Arrange
    const expected = originUrl(
      v.parse(controlOrigin, "deploy.example.com"),
    );

    // Act
    const result = isOriginAllowed(method, origin, expected);

    // Assert
    expect(result).toBe(allowed);
  },
);
