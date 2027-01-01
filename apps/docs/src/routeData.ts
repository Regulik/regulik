import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { cardFor, cardPath, cardSize } from "./lib/social-cards.ts";

// Starlight already sets the title, description and URL of a shared page.
export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  const card = cardFor(route.id);

  // Social networks only follow absolute image URLs.
  const image = new URL(cardPath(card), context.site).href;
  const alt = card.headline.join(" ") + " " + card.subtitle;

  for (
    const [key, content] of [
      ["og:image", image],
      ["og:image:type", "image/jpeg"],
      ["og:image:width", String(cardSize.width)],
      ["og:image:height", String(cardSize.height)],
      ["og:image:alt", alt],
    ] as const
  ) {
    route.head.push({ tag: "meta", attrs: { property: key, content } });
  }

  for (
    const [name, content] of [
      ["twitter:image", image],
      ["twitter:image:alt", alt],
    ] as const
  ) {
    route.head.push({ tag: "meta", attrs: { name, content } });
  }
});
