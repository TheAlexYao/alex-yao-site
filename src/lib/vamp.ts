// Facts for /tools/vamp/ and /tools/vamp.md, so both versions stay the same.
// Measurements: https://github.com/TheAlexYao/vamp/blob/main/benchmarks/vamp.md
import { VAMP } from './tools';

export const VAMP_HEADLINE = 'Show your coding agent exactly what to change';
export const VAMP_INTRO =
  'Mark a screenshot, and your agent gets each note with its coordinates and a full-resolution crop. After the edit, Vamp compares the two versions and shows what changed, what was missed, and what moved without being asked.';

export const VAMP_BENCHMARKS = `${VAMP.repo}/blob/main/benchmarks/vamp.md`;

export const VAMP_NUMBERS = [
  { value: '2.25 ms', label: 'Median MCP read: the overview plus 6 crops' },
  { value: '59.96 ms', label: 'Median full loop: read, brief, and OKLab diff' },
  { value: '473', label: 'Median text tokens for a 6-note brief' },
  { value: '521 KB', label: 'arm64 CLI that links only Apple system frameworks' },
];

export const VAMP_NUMBERS_NOTE =
  'Measured on an Apple M5 Pro with a synthetic 1440 × 900 window, 30 runs per operation. Times exclude the model and your own review. The token count covers the brief text and leaves out images.';

export const VAMP_COMPARISON = [
  {
    feature: 'Pixels to check one note',
    flat: 'The whole image: 1,296,000 at 1440 × 900',
    cleanshot: 'The whole image, or an area you crop by hand',
    vamp: 'A 161 × 161 crop per pin: 25,921, or 98% fewer',
  },
  {
    feature: 'A crop for each mark',
    flat: 'None',
    cleanshot: 'Marks are drawn onto one image',
    vamp: 'A clean 1:1 crop for every mark, with its note and coordinates',
  },
  {
    feature: 'Hiding secrets',
    flat: 'None',
    cleanshot: 'Black Out, blur, and pixelate. Project files keep them editable',
    vamp: 'A solid fill that permanently overwrites the pixels in the saved capture',
  },
  {
    feature: 'Checking the fix',
    flat: 'Compare by eye',
    cleanshot: 'Compare by eye',
    vamp: 'An OKLab visual diff with a verdict for every mark',
  },
  {
    feature: 'Size and license',
    flat: 'Just the image file',
    cleanshot: '70 MB app, paid and closed source',
    vamp: '521 KB native arm64 CLI, zero Electron, MIT',
  },
];

export const VAMP_COMPARISON_NOTE =
  'CleanShot X 5.0.5, checked December 27, 2026. It also records video, which Vamp does not. The Vamp menu-bar app is 2.8 MB with its icons.';

export const VAMP_REQUIREMENTS =
  'You need an Apple Silicon Mac on macOS 15 or later. Building from source also needs Xcode Command Line Tools and Blood 0.0.23.';

export const VAMP_INSTALL = [
  {
    title: 'Install the prebuilt binary',
    note: 'Verifies the SHA-256 checksum, clears macOS quarantine on the ad-hoc signed bundle, and installs ~/.local/bin/vamp and ~/Applications/Vamp.app.',
    code: `f=$(mktemp) \\
  && curl -fsSL https://raw.githubusercontent.com/TheAlexYao/vamp/main/install.sh -o "$f" \\
  && sh "$f" && rm -f "$f" \\
  && "$HOME/.local/bin/vamp" doctor --json`,
  },
  {
    title: 'Or build from source (optional)',
    note: 'Requires Xcode Command Line Tools and Blood 0.0.23. Keep the cloned folder because make install links ~/.local/bin/vamp to it (remove any prebuilt ~/.local/bin/vamp first).',
    code: `curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
blood toolchain install 0.0.23
blood toolchain default 0.0.23
git clone https://github.com/TheAlexYao/vamp.git && cd vamp && make install
export PATH="$HOME/.local/bin:$PATH"
vamp doctor --json`,
  },
];

export const VAMP_PERMISSION_NOTE =
  'To capture windows, allow Screen Recording for Vamp or your terminal in System Settings, then reopen it. Marking up and comparing existing PNGs works without that access.';

export const VAMP_MCP = [
  { client: 'Codex', code: 'codex mcp add vamp -- "$HOME/.local/bin/vamp" mcp' },
  { client: 'Claude Code', code: 'claude mcp add --scope user --transport stdio vamp -- "$HOME/.local/bin/vamp" mcp' },
  { client: 'Antigravity (agy)', code: 'agy mcp add --type stdio vamp "$HOME/.local/bin/vamp" mcp' },
];

export const VAMP_FIRST_PROMPT =
  'Use Vamp to read my last marked screenshot. Inspect the crop for each note, change only what I marked, then compare the result to the original. Flag anything else that moved.';

export const VAMP_DEMO_INTRO =
  'One app screen, five requested changes, one revision. Four of the five areas changed. The rename to “Send the media kit” was missed, and the page heading moved up 5 pixels without being asked.';

interface Box { x: number; y: number; w: number; h: number }
export interface DemoCase {
  label: string;
  ask: string;
  result: string;
  explain: string;
  flag: boolean;
  view: Box;
  changes: Box[];
}

/** Size of the before and after screenshots in public/tools/vamp/. */
export const DEMO_IMAGE = { w: 1440, h: 900 };

export const VAMP_DEMO: DemoCase[] = [
  {
    label: 'Button color',
    ask: 'Switch New task to blue.',
    result: 'Changed',
    explain: 'New task changed from navy to blue.',
    flag: false,
    view: { x: 1124, y: 72, w: 300, h: 138 },
    changes: [{ x: 1178, y: 112, w: 192, h: 58 }],
  },
  {
    label: 'Avatar',
    ask: 'Align this owner’s avatar with the row above.',
    result: 'Changed',
    explain: 'MJ now lines up with CL in the row above.',
    flag: false,
    view: { x: 865, y: 333, w: 366, h: 169 },
    changes: [{ x: 1021, y: 449, w: 66, h: 36 }],
  },
  {
    label: 'Task name',
    ask: 'Rename this task to “Send the media kit”.',
    result: 'Missed',
    explain: 'Both versions say “Send the press kit”. No pixels changed here, so there is no red box to show.',
    flag: true,
    view: { x: 350, y: 487, w: 330, h: 152 },
    changes: [],
  },
  {
    label: 'Shorter title',
    ask: 'Drop the word “the” from this task title.',
    result: 'Changed',
    explain: '“Review the launch email” is now “Review launch email”.',
    flag: false,
    view: { x: 397, y: 397, w: 286, h: 131 },
    changes: [{ x: 504, y: 458, w: 160, h: 16 }],
  },
  {
    label: 'Completed',
    ask: 'Collapse Completed by default.',
    result: 'Check behavior',
    explain: 'The list is collapsed here. Reopen the app to check that it starts that way.',
    flag: false,
    view: { x: 301, y: 702, w: 420, h: 193 },
    changes: [
      { x: 361, y: 748, w: 13, h: 16 },
      { x: 359, y: 810, w: 26, h: 26 },
      { x: 422, y: 814, w: 223, h: 16 },
    ],
  },
  {
    label: 'Page heading',
    ask: 'A change outside the five requests',
    result: 'Not requested',
    explain: 'The page title moved up 5 pixels. No note mentioned it.',
    flag: true,
    view: { x: 322, y: 58, w: 360, h: 166 },
    changes: [
      { x: 358, y: 113, w: 135, h: 39 },
      { x: 507, y: 115, w: 138, h: 37 },
    ],
  },
];
