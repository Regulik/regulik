import { Dispatcher } from "./routing/infra/route/dispatcher.ts";
import type { Bindings } from "./shared/infra/workerd/bindings.ts";
import { ReleaseWorkers } from "./shared/infra/workerd/release-workers.ts";
import { RouteStore } from "./shared/infra/workerd/route-store.ts";
import { unexpectedError } from "./shared/infra/route/error-response.ts";

export default {
  fetch(request: Request, env: Bindings): Promise<Response> {
    const dispatcher = new Dispatcher(
      new RouteStore(env.routes),
      ReleaseWorkers.fromBindings(env),
    );

    return dispatcher.dispatch(request).catch(unexpectedError);
  },
};
