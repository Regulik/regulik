// Images that social networks and messengers attach to a shared link.
// Every card costs about 50 KB of the app bundle, so there are only a few.
export interface SocialCard {
  name: string;
  headline: string[];
  subtitle: string;
  label: string;
  // A pose from the brand kit, matched to what the page is about.
  pose: "awake" | "deploying" | "flying";
  // The social banner on charcoal, or the launch poster on Signal Red.
  layout: "banner" | "poster";
}

export const cardSize = { width: 1200, height: 630 };

const home: SocialCard = {
  name: "home",
  headline: ["One user.", "A thousand", "apps."],
  subtitle: "A cloud for small software.",
  label: "BUILD IT. JUST FOR YOU.",
  pose: "awake",
  layout: "banner",
};

const agent: SocialCard = {
  name: "agent",
  headline: ["Build it.", "Just for", "you."],
  subtitle: "Ask an agent. Push to deploy.",
  label: "REGULIK / DOCS / AGENTS",
  pose: "flying",
  layout: "banner",
};

const tutorials: SocialCard = {
  name: "tutorials",
  headline: ["Deploy", "small", "software."],
  subtitle: "From an empty VM to HTTPS.",
  label: "REGULIK / DOCS / TUTORIALS",
  pose: "deploying",
  layout: "banner",
};

const manifesto: SocialCard = {
  name: "manifesto",
  headline: ["BUILD IT.", "JUST FOR", "YOU."],
  subtitle: "The Regulik manifesto.",
  label: "DEPLOY SMALL.",
  pose: "awake",
  layout: "poster",
};

export const socialCards = [home, tutorials, agent, manifesto];

export function cardFor(pageId: string): SocialCard {
  if (pageId === "manifesto") return manifesto;
  if (pageId === "tutorials/build-with-an-agent" || pageId === "agents") {
    return agent;
  }

  return pageId.startsWith("tutorials/") ? tutorials : home;
}

export function cardPath(card: SocialCard): string {
  return `/og/${card.name}.jpg`;
}
