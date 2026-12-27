// Public facts about Alex and the studios, in one place.
// Rules for what may appear here: ~/hq/context/public-profiles.md
// (no city, no personal inbox, nothing parked or below the quality bar).

export const SITE = 'https://www.alexyao.me';
export const SITE_NAME = 'Alex Yao';
export const EMAIL = 'hi@alexyao.me';
export const X_HANDLE = '@TheAlexYao';
export const DEFAULT_OG = '/og-image.png';

export const BIO_SHORT =
  'Founder of Aineko Games and Glass Rocket. Lead Instructor at Agent-J+. Writing on AI-native games, multi-agent studios, and what actually survives real players.';

export const NAV = [
  { label: 'Writing', href: '/' },
  { label: 'Games', href: 'https://aineko.cat' },
  { label: 'Guides', href: '/guides/' },
  { label: 'Tools', href: '/tools/' },
  { label: 'Store', href: '/store/' },
  { label: 'About', href: '/about/' },
] as const;

export const SOCIAL = {
  x: 'https://x.com/TheAlexYao',
  github: 'https://github.com/TheAlexYao',
  linkedin: 'https://linkedin.com/in/thealexyao',
  twitch: 'https://twitch.tv/thealexyao',
  youtube: 'https://youtube.com/@TheAlexYao',
} as const;

export const STUDIOS = [
  {
    name: 'Aineko Games',
    url: 'https://aineko.cat',
    role: 'Founder',
    note: 'Indie games studio building browser and Spawn games in the open.',
  },
  {
    name: 'Glass Rocket',
    url: 'https://glassrocketgames.com',
    role: 'Founder',
    note: 'Independent Roblox game studio shipping fast-iteration worlds.',
  },
  {
    name: 'Agent-J+',
    url: 'https://agent-j-plus.com',
    role: 'Lead Instructor',
    note: 'Online community and technical curriculum where builders go from prompting to shipping production AI agents and real software.',
  },
  {
    name: 'Aineko Labs',
    url: 'https://ainekolabs.com',
    role: 'Founder',
    note: 'Multi-agent systems and studio infrastructure behind the studios.',
  },
] as const;

// Counts checked 2026-12-22 (public-profiles.md). Update with the date when they change.
export const NOW_SHIPPING = [
  {
    name: 'Ricochet Arena',
    url: 'https://www.spawn.co/@ainekogames/ricochet-arena',
    note: 'Spawn',
  },
  {
    name: 'Flood a School!',
    url: 'https://www.roblox.com/games/138491724963236/Flood-a-School',
    note: '173k+ plays',
  },
  {
    name: 'Clean a Building!',
    url: 'https://www.roblox.com/games/136973358182028/Clean-a-Building',
    note: 'Roblox',
  },
] as const;

export const FOOTER_LINKS = [
  { label: 'Aineko Games', href: 'https://aineko.cat' },
  { label: 'Glass Rocket', href: 'https://glassrocketgames.com' },
  { label: 'Agent-J+', href: 'https://agent-j-plus.com' },
  { label: 'Email', href: `mailto:${EMAIL}` },
  { label: 'RSS', href: '/rss.xml' },
  { label: 'llms.txt', href: '/llms.txt' },
] as const;

// The email list Worker (worker/). Override with PUBLIC_LIST_API_URL for local testing.
export const LIST_API_URL = (import.meta.env.PUBLIC_LIST_API_URL || 'https://list.ainekolabs.com').replace(/\/+$/, '');

export const absolute = (path: string) => new URL(path, SITE).href;
