export interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerStub {
  getEntrypoint(): Fetcher;
}

export interface WorkerCode {
  compatibilityDate: string;
  compatibilityFlags: string[];
  globalOutbound: null;
  mainModule: string;
  modules: Record<string, string>;
}

export interface WorkerLoader {
  get(key: string, init: () => Promise<WorkerCode>): WorkerStub;
  load(source: WorkerCode): WorkerStub;
}

export interface Bindings {
  routes: Fetcher;
  artifacts: Fetcher;
  loader: WorkerLoader;
}
