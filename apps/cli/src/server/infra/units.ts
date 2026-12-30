import type { Configuration } from "../domain/configuration.ts";

export const caddyVersion = "2.10.2";
export const caddyBinary = "/usr/local/lib/regulik/caddy";
export const caddyUnit = "/etc/systemd/system/regulik-caddy.service";
export const caddyHome = "/var/lib/regulik-caddy";
export const data = "/var/lib/regulik";
export const settings = "/etc/regulik";
export const credentials = settings + "/credentials";

export const containerfile = `FROM docker.io/library/node:26.15.1-bookworm
WORKDIR /opt/regulik
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY apps apps
COPY packages packages
RUN npm run build
USER node
`;

// The permission listener is loopback-only. It sees route files read-only
// and cannot proxy requests to the application or the administrative API.
export function caddyfile(config: Configuration): string {
  const domain = config.applicationsDomain.replaceAll(".", "[.]");
  return `{
  admin off
  servers {
    protocols h1 h2
  }
  email ${config.adminEmail}
  on_demand_tls {
    ask http://127.0.0.1:9080/allow
  }
}

http://127.0.0.1:9080 {
  bind 127.0.0.1
  root * ${data}/routes
  @platform {
    path /allow
    query domain=${config.deployHostname}
  }
  respond @platform 200
  @published {
    path /allow
    expression \`{query.domain}.matches('^[a-z0-9][a-z0-9-]*[.]${domain}$')\`
    file /{query.domain}.json
  }
  respond @published 200
  respond 403
}

${config.deployHostname} {
  reverse_proxy 127.0.0.1:3000
}

https:// {
  tls {
    on_demand
  }
  @apps host *.${config.applicationsDomain}
  # Preserve order: Caddy otherwise sorts respond before reverse_proxy.
  route {
    reverse_proxy @apps 127.0.0.1:8080
    respond 404
  }
}
`;
}

export const caddyService = `[Unit]
Description=Regulik HTTPS server
Wants=network-online.target
After=network-online.target

[Service]
User=caddy
Group=caddy
StateDirectory=regulik-caddy
StateDirectoryMode=0700
Environment=XDG_DATA_HOME=${caddyHome}/data
Environment=XDG_CONFIG_HOME=${caddyHome}/config
ExecStartPre=${caddyBinary} validate --config ${settings}/Caddyfile --adapter caddyfile
ExecStart=${caddyBinary} run --config ${settings}/Caddyfile --adapter caddyfile
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
UMask=0077
ReadOnlyPaths=${data}/routes
InaccessiblePaths=${credentials} ${data}/control ${data}/artifacts ${data}/home
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
`;

export const serviceNames = ["regulik-control", "regulik-runtime"] as const;
export type ServiceName = typeof serviceNames[number];

export function units(uid: string, image: string): Record<ServiceName, string> {
  function unit(options: string): string {
    return `[Container]
Image=${image}
Network=host
UserNS=keep-id
User=${uid}
DropCapability=all
LogDriver=journald
${options}

[Service]
Restart=always
RestartSec=3
# The first rootless container creation can take several minutes.
TimeoutStartSec=600

[Install]
WantedBy=default.target
`;
  }

  return {
    "regulik-control": unit(
      `Volume=${data}/control:${data}:rw
Volume=${data}/routes:${data}/routes:rw
Volume=${data}/artifacts:${data}/artifacts:rw
Volume=${credentials}:/run/credentials/regulik:ro
Exec=node apps/control/src/main.ts`,
    ),
    "regulik-runtime": unit(
      `Volume=${data}/routes:${data}/routes:ro
Volume=${data}/artifacts:${data}/artifacts:ro
Exec=/opt/regulik/node_modules/.bin/workerd serve --experimental apps/gateway/config.capnp`,
    ),
  };
}
