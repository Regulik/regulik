import {
  type HostError,
  type Hosts,
  manageHosts,
  selectHost,
} from "../domain/hosts.ts";

const messages: Record<HostError, string> = {
  invalid_name: "Invalid host name",
  missing_selection: "Select a host with ruli host use <name>",
  unknown_host: "Unknown host",
  duplicate_host: "Host already exists",
  invalid_origin: "Expected an HTTPS origin without a path",
  invalid_command:
    "Expected host add <name> --url <origin>, list or use <name>",
};

interface Session {
  origin: string;
  cookie: string;
}

export interface ProfileStore {
  locked<T>(apply: () => T): T;
  loadHosts(): Hosts;
  saveHosts(state: Hosts): void;
  session(name: string): Session | undefined;
  saveSession(name: string, session: Session): void;
  removeSession(name: string): void;
}

function profile(store: ProfileStore) {
  function select() {
    const { name, base, initial } = store.locked(() => {
      const selected = selectHost(store.loadHosts());
      if ("error" in selected) throw new Error(messages[selected.error]);

      return {
        name: selected.name,
        base: selected.url,
        initial: store.session(selected.name),
      };
    });

    function unchanged() {
      const host = selectHost(store.loadHosts(), name);
      const current = store.session(name);
      return !("error" in host) && host.url === base &&
        current?.origin === initial?.origin &&
        current?.cookie === initial?.cookie;
    }

    return {
      name,
      base,
      session() {
        if (initial?.origin !== base) {
          throw new Error("Run ruli auth login");
        }
        return initial.cookie;
      },
      login(cookie: string) {
        store.locked(() => {
          if (!unchanged()) {
            throw new Error(
              "Profile or session changed during login. Retry login.",
            );
          }
          store.saveSession(name, { origin: base, cookie });
        });
      },
      logout() {
        store.locked(() => {
          if (unchanged()) store.removeSession(name);
        });
      },
    };
  }

  function manage(action: "add" | "use" | "list", name?: string, url?: string) {
    return store.locked(() => {
      const state = store.loadHosts();
      const decision = manageHosts(state, action, name, url);
      if ("error" in decision) {
        return {
          kind: "error" as const,
          error: decision.error,
          message: messages[decision.error],
        };
      }
      if (decision.kind === "list") return decision;

      const current = decision.kind === "save" ? decision.next : state;
      if (decision.kind === "save") store.saveHosts(current);

      return {
        kind: decision.kind,
        action,
        output: decision.output,
        active: current.active === decision.output.name,
      };
    });
  }

  return { select, manage };
}

export type HostResult = ReturnType<ReturnType<typeof profile>["manage"]>;
export { profile };
