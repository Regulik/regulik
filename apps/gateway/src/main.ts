import { dispatch } from "./dispatch-request/index.ts";
import type { Bindings } from "./runtime/index.ts";
import { unexpectedError } from "./error-response.ts";

export default {
  fetch(request: Request, env: Bindings): Promise<Response> {
    return dispatch(request, env).catch(unexpectedError);
  },
};
