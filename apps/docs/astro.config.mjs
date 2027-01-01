// @ts-check
import { execFileSync } from "node:child_process";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import starlightLlmsTxt from "starlight-llms-txt";
import starlightPageActions from "starlight-page-actions";
import { terminalColors } from "./src/terminal-colors.ts";

const repository = "https://github.com/Regulik/regulik";

function version() {
  try {
    return execFileSync("git", ["describe", "--tags", "--always"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unreleased";
  }
}

export default defineConfig({
  // llms.txt and the AI page actions need absolute URLs.
  site: process.env.DOCS_SITE_URL || "http://localhost:4321",
  trailingSlash: "always",
  devToolbar: { enabled: false },
  vite: {
    define: { __DOCS_VERSION__: JSON.stringify(version()) },
    // Interactive examples run the schemas of the server itself.
    resolve: { dedupe: ["valibot"] },
    server: { fs: { allow: ["../.."] } },
  },
  integrations: [
    starlight({
      title: "Regulik Docs",
      description: "A cloud for small software.",
      logo: {
        light: "./src/assets/regulik-light.svg",
        dark: "./src/assets/regulik-dark.svg",
        replacesTitle: true,
      },
      favicon: "/favicon.svg",
      head: [
        {
          tag: "link",
          attrs: { rel: "icon", type: "image/png", href: "/favicon-32.png" },
        },
        {
          tag: "link",
          attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
        },
      ],
      routeMiddleware: "./src/routeData.ts",
      social: [{ icon: "github", label: "GitHub", href: repository }],
      editLink: { baseUrl: repository + "/edit/main/apps/docs/" },
      lastUpdated: false,
      customCss: [
        "./src/styles/fonts.css",
        "./src/styles/brand.css",
        "./src/styles/manifesto.css",
      ],
      components: {
        Footer: "./src/components/Footer.astro",
        Header: "./src/components/Header.astro",
        SocialIcons: "./src/components/SocialIcons.astro",
        ThemeSelect: "./src/components/ThemeToggle.astro",
      },
      // Code blocks follow the site theme, on the same surfaces as the examples.
      expressiveCode: {
        themes: ["github-dark-high-contrast", "github-light-high-contrast"],
        useStarlightUiThemeColors: false,
        plugins: [terminalColors()],
        styleOverrides: {
          codeBackground: "var(--rg-code-bg)",
          borderColor: "var(--sl-color-gray-5)",
          frames: {
            editorActiveTabBackground: "var(--rg-code-bg)",
            editorActiveTabIndicatorTopColor: "var(--rg-signal)",
            editorTabBarBackground: "var(--sl-color-gray-6)",
            editorTabBarBorderBottomColor: "var(--sl-color-gray-5)",
            terminalBackground: "var(--rg-code-bg)",
            terminalTitlebarBackground: "var(--sl-color-gray-6)",
            terminalTitlebarBorderBottomColor: "var(--sl-color-gray-5)",
            frameBoxShadowCssValue: "none",
          },
        },
      },
      plugins: [
        starlightLinksValidator(),
        starlightLlmsTxt({
          projectName: "Regulik",
          description:
            "Open-source infrastructure for small applications: a self-hosted cloud that runs many Fetch API apps in one workerd process.",
          details:
            "Every page is also available as Markdown: replace the trailing slash of its URL with .md, or send `Accept: text/markdown`.",
          promote: ["index*", "tutorials/**", "reference/app-contract"],
        }),
        starlightPageActions({ actions: { markdown: true } }),
      ],
      sidebar: [
        { label: "Setup planner", link: "/learn/setup/" },
        {
          label: "Tutorials",
          items: [
            "tutorials/run-a-server",
            "tutorials/first-app",
            "tutorials/build-with-an-agent",
          ],
        },
        {
          label: "How-to guides",
          items: [
            "how-to/install-the-cli",
            "how-to/deploy-from-github",
            "how-to/manage-tokens",
            "how-to/fix-a-deployment",
            "how-to/change-domains",
            "how-to/operate-the-server",
            "how-to/run-from-source",
          ],
        },
        {
          label: "Reference",
          items: [
            "reference/app-contract",
            "reference/cli",
            "reference/deploy-action",
            "reference/http-api",
            "reference/errors",
            "reference/server",
            "reference/route-manifest",
          ],
        },
        {
          label: "Explanation",
          items: [
            "explanation/how-it-works",
            "explanation/deployments",
            "explanation/trust-model",
          ],
        },
        { label: "Manifesto", link: "/manifesto/" },
        { label: "Docs for agents", link: "/agents/" },
      ],
    }),
  ],
});
