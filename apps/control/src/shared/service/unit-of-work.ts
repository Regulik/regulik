export interface UnitOfWork {
  // Runs the block in one write transaction. A thrown error rolls it back, a
  // returned failure does not. The block cannot be async: the connection is
  // shared, so other requests would join the transaction while it waits.
  execute<T>(block: () => T extends PromiseLike<unknown> ? never : T): T;
}
