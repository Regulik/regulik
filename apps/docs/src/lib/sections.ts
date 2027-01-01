// The documentation sections linked from the header. Each opens its first page.
export interface Section {
  label: string;
  href: string;
  // The ids of the pages that belong to the section start with this.
  prefix: string;
}

export const sections: Section[] = [
  {
    label: "Tutorials",
    href: "/tutorials/run-a-server/",
    prefix: "tutorials/",
  },
  { label: "How-to", href: "/how-to/install-the-cli/", prefix: "how-to/" },
  {
    label: "Reference",
    href: "/reference/app-contract/",
    prefix: "reference/",
  },
  {
    label: "Explanation",
    href: "/explanation/how-it-works/",
    prefix: "explanation/",
  },
  { label: "Manifesto", href: "/manifesto/", prefix: "manifesto" },
];

export function isCurrent(section: Section, pageId: string): boolean {
  return pageId.startsWith(section.prefix);
}
