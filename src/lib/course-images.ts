export const COURSE_IMAGE_DEFAULT =
  "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=640&q=80";

const COURSE_IMAGE_RULES: { keywords: string[]; url: string; subtitle: string }[] = [
  {
    keywords: ["math", "calculus", "algebra", "geometry"],
    url: "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=640&q=80",
    subtitle: "Numbers, calculus & problem solving",
  },
  {
    keywords: ["physic", "mechanic", "optic", "quantum"],
    url: "https://images.unsplash.com/photo-1636466497217-26a8cbeaf0aa?auto=format&fit=crop&w=640&q=80",
    subtitle: "Mechanics, electricity & waves",
  },
  {
    keywords: ["chem", "organic", "inorganic"],
    url: "https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?auto=format&fit=crop&w=640&q=80",
    subtitle: "Matter, bonding & reactions",
  },
  {
    keywords: ["biolog", "genetic", "anatomy", "botan", "zoolog"],
    url: "https://images.unsplash.com/photo-1530026405186-ed1f139313f8?auto=format&fit=crop&w=640&q=80",
    subtitle: "Life, cells & living systems",
  },
  {
    keywords: ["english", "grammar", "literature", "reading", "amharic", "afaan", "language"],
    url: "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=640&q=80",
    subtitle: "Reading, grammar & vocabulary",
  },
  {
    keywords: ["histor", "ancient", "heritage"],
    url: "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=640&q=80",
    subtitle: "Ethiopian & world history",
  },
  {
    keywords: ["geog", "climate", "earth", "map"],
    url: "https://images.unsplash.com/photo-1526778548025-fa2f459cd5c1?auto=format&fit=crop&w=640&q=80",
    subtitle: "Maps, climate & human systems",
  },
  {
    keywords: ["econom", "financ", "market", "account", "manage", "business", "commerce"],
    url: "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=640&q=80",
    subtitle: "Markets, growth & policy",
  },
  {
    keywords: ["civic", "ethic", "law", "politic", "citizenship", "government"],
    url: "https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=640&q=80",
    subtitle: "Ethics, law & citizenship",
  },
  {
    keywords: ["sat", "aptitude", "scholastic", "verbal", "reasoning", "iq"],
    url: "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=640&q=80",
    subtitle: "Verbal & quantitative aptitude",
  },
  {
    keywords: ["comput", "ict", "program", "software", "tech", "inform"],
    url: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=640&q=80",
    subtitle: "Computing, logic & systems",
  },
];

export function isValidHttpsImageUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function getCourseCover(slug: string, name: string, customImageUrl?: string | null): {
  imageUrl: string;
  subtitle: string;
} {
  const haystack = `${slug} ${name}`.toLowerCase();
  const match = COURSE_IMAGE_RULES.find((rule) => rule.keywords.some((kw) => haystack.includes(kw)));
  return {
    imageUrl: isValidHttpsImageUrl(customImageUrl)
      ? customImageUrl.trim()
      : match?.url ?? COURSE_IMAGE_DEFAULT,
    subtitle: match?.subtitle ?? "Practice questions & exams",
  };
}
