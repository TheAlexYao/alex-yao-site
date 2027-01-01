import { absolute } from './site';

/** Live projects shown on the homepage Work section and at /work/. One list, used by every page and Markdown companion. */
export interface WorkItem {
  slug: string;
  title: string;
  category: string;
  meta: string;
  /** One line, for cards and lists. */
  tagline: string;
  /** Two sentences, for the /work/ gallery. */
  summary: string;
  href: string;
  cta: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  /** True when href leaves this site. */
  external: boolean;
  /** 960x540 WebP in public/work/. */
  image: string;
  imageAlt: string;
  /** Featured items get the large cards on the homepage. */
  featured: boolean;
}

export const WORK_DESCRIPTION =
  'Games, iOS apps, and open-source tools I have built. Real production code written by AI agents under human direction.';

// Counts checked 2026-12-31 (public-profiles.md). Update with the date when they change.
export const WORK_ITEMS: WorkItem[] = [
  {
    slug: 'speak-chinese-shoot-demons',
    title: 'Speak Chinese to Shoot Demons',
    category: 'Web Game',
    meta: 'Play in browser',
    tagline: 'Voice-controlled 3D retro shooter where you speak Mandarin aloud to blast demons.',
    summary:
      'Speak Mandarin words aloud to lock on and blast demons in a retro 3D browser shooter. Free 12-stage demo covering 150 HSK 1 words with spaced repetition and real-time voice detection.',
    href: 'https://speak-chinese-shoot-demons.super-lab-72ae.workers.dev/',
    cta: 'Play demo',
    external: true,
    image: '/work/speak-chinese-shoot-demons.webp',
    imageAlt: 'Speak Chinese to Shoot Demons key art showing a retro pixel-art shotgun blasting two demons wearing Chinese character talismans.',
    featured: true,
  },
  {
    slug: 'momoroll',
    title: 'MomoRoll',
    category: 'iOS App',
    meta: 'App Store',
    tagline: 'Private on-device iPhone photo cleaner. Swipe to delete, compare bursts, and shrink videos.',
    summary:
      'Private on-device photo cleaner for iPhone. Swipe through your camera roll, compare similar shots side by side, convert Live Photos to stills, and shrink large videos with no ads or weekly subscriptions.',
    href: 'https://apps.apple.com/us/app/momoroll-swipe-photo-cleaner/id6852920031',
    cta: 'App Store',
    secondaryHref: 'https://momoroll.pages.dev/',
    secondaryLabel: 'Website',
    external: true,
    image: '/work/momoroll.webp',
    imageAlt: 'MomoRoll card showing Momo the cream and orange cat next to Swipe to delete. Keep the best shot.',
    featured: true,
  },
  {
    slug: 'vamp',
    title: 'Vamp',
    category: 'Open Source',
    meta: 'macOS, MIT',
    tagline: 'Native 521 KB Mac tool for marking screenshots and checking coding-agent visual edits.',
    summary:
      '521 KB native Mac screenshot, markup, and visual-diff MCP tool for coding agents. Drop numbered pins on what needs to change, hand them to an agent, and inspect before-and-after diffs.',
    href: '/tools/vamp/',
    cta: 'View tool',
    secondaryHref: 'https://github.com/TheAlexYao/vamp',
    secondaryLabel: 'GitHub',
    external: false,
    image: '/work/vamp.webp',
    imageAlt: 'Vamp visual diff interface showing four passed UI edits, one missed change, and one unrequested header shift.',
    featured: false,
  },
  {
    slug: 'flood-a-school',
    title: 'Flood a School!',
    category: 'Roblox',
    meta: '189K+ visits',
    tagline: 'Fast-paced Roblox school survival game built by Glass Rocket.',
    summary: 'Fast-paced Roblox school survival game from Glass Rocket. Over 189,000 plays and 8,400 community members on Roblox.',
    href: 'https://www.roblox.com/games/138491724963236/Flood-a-School',
    cta: 'Play on Roblox',
    secondaryHref: 'https://glassrocketgames.com',
    secondaryLabel: 'Glass Rocket',
    external: true,
    image: '/work/flood-a-school.webp',
    imageAlt: 'Flood a School! artwork showing two Roblox players swimming down a bright flooded school hallway lined with yellow lockers.',
    featured: false,
  },
  {
    slug: 'ricochet-arena',
    title: 'Ricochet Arena',
    category: 'Spawn',
    meta: 'Arena brawler',
    tagline: 'Spinning-top arena brawler with 75-second Brawl and Duel rounds.',
    summary:
      'Spinning-top arena brawler from Aineko Games on Spawn. Pull back, launch into the arena, and knock rivals off the stage in fast 75-second Brawl and Duel rounds.',
    href: 'https://www.spawn.co/@ainekogames/ricochet-arena',
    cta: 'Play on Spawn',
    secondaryHref: 'https://aineko.cat',
    secondaryLabel: 'Aineko Games',
    external: true,
    image: '/work/ricochet-arena.webp',
    imageAlt: 'Ricochet Arena cover art with red and blue spinning tops colliding in sparks in front of a crowd.',
    featured: false,
  },
];

export const FEATURED_WORK = WORK_ITEMS.filter((item) => item.featured);
export const MORE_WORK = WORK_ITEMS.filter((item) => !item.featured);

/** Absolute URL of a work item's main link (some point inside this site). */
export const workUrl = (item: WorkItem) => absolute(item.href);
