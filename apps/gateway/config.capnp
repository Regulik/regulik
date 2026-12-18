using Workerd = import "/workerd/workerd.capnp";
const bindings :List(Workerd.Worker.Binding) = [
  (name = "routes", service = "routes"),
  (name = "artifacts", service = "artifacts"),
  (name = "loader", workerLoader = (id = "releases"))
];
const config :Workerd.Config = (
  services = [
    (name = "gateway", worker = (
      modules = [(name = "main.js", esModule = embed "dist/main.js")],
      compatibilityDate = "2026-12-16", bindings = .bindings)),
    (name = "internal", worker = (
      modules = [(name = "internal.js", esModule = embed "dist/internal.js")],
      compatibilityDate = "2026-12-16", bindings = .bindings)),
    (name = "routes", disk = (path = "/var/lib/regulik/routes", writable = false)),
    (name = "artifacts", disk = (path = "/var/lib/regulik/artifacts", writable = false))
  ],
  sockets = [
    (name = "public", address = "127.0.0.1:8080", http = (), service = "gateway"),
    (name = "internal", address = "127.0.0.1:8081", http = (), service = "internal")
  ]
);
