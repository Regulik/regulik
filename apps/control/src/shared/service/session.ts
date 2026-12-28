// Check on the same SQLite connection inside the caller's write transaction.
export interface SessionCheck {
  isActive(): boolean;
}
