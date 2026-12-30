import { strict as assert } from "node:assert";
import * as v from "valibot";
import { configuration } from "../../apps/cli/src/server/domain/configuration.ts";
import {
  caddyfile,
  caddyVersion,
} from "../../apps/cli/src/server/infra/units.ts";

Deno.test("Caddy proxies a published application over HTTPS before the fallback 404", async () => {
  // Arrange
  const config = v.parse(configuration, {
    deployHostname: "deploy.example.com",
    applicationsDomain: "apps.example.com",
    adminEmail: "admin@example.com",
  });
  const host = "smoke." + config.applicationsDomain;
  const local = caddyfile(config).replace(
    "{",
    "{\n  local_certs\n  skip_install_trust",
  );
  const script = `
mkdir -p /var/lib/regulik/routes
touch /var/lib/regulik/routes/${host}.json
cat > /tmp/Caddyfile <<'END'
${local}
http://:8080 {
  bind 127.0.0.1
  respond /_platform/health "gateway-ok" 200
}
END
caddy start --config /tmp/Caddyfile --adapter caddyfile >/tmp/caddy.log 2>&1 || { cat /tmp/caddy.log >&2; exit 1; }
wget -S --no-check-certificate -O- https://${host}/_platform/health
`;

  // Act
  const result = await new Deno.Command("podman", {
    args: [
      "run",
      "--rm",
      "--network",
      "none",
      "--add-host",
      host + ":127.0.0.1",
      `docker.io/library/caddy:${caddyVersion}-alpine`,
      "sh",
      "-ec",
      script,
    ],
  }).output();

  // Assert
  const decoder = new TextDecoder();
  const diagnostics = decoder.decode(result.stderr);
  assert.equal(result.code, 0, diagnostics);
  assert.match(diagnostics, /HTTP\/1\.1 200 /);
  assert.equal(decoder.decode(result.stdout), "gateway-ok");
});
