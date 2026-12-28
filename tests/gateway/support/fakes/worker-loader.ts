import type { Bindings } from "../../../../apps/gateway/src/shared/infra/workerd/bindings.ts";

type WorkerCode = Parameters<Bindings["loader"]["load"]>[0];
type Handler = (request: Request) => Response | Promise<Response>;
type Factory = (source: WorkerCode) => Handler;

export function workerLoader(create: Factory): Bindings["loader"] {
  const workers = new Map<string, Promise<Handler>>();

  function stub(handler: Promise<Handler>) {
    return {
      getEntrypoint: () => ({
        async fetch(request: Request) {
          const handle = await handler;
          return handle(request);
        },
      }),
    };
  }

  return {
    get(key, init) {
      const cached = workers.get(key);
      if (cached) return stub(cached);

      const handler = init().then(create);
      workers.set(key, handler);

      return stub(handler);
    },
    load(source) {
      return stub(Promise.resolve(create(source)));
    },
  };
}
