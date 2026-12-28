import { bodyLimit } from "hono/body-limit";
import { errorResponse } from "./error-response.ts";

// Generous for credentials and installation settings.
const maxJsonBodyBytes = 16 * 1024;

export const limitJsonBody = bodyLimit({
  maxSize: maxJsonBodyBytes,
  onError: () => errorResponse("payload-too-large"),
});
