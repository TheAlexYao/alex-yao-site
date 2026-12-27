import { SITE } from './site';

/** Open-source tools listed at /tools/. Each one has a page at src/pages/tools/<slug>.astro and a Markdown companion. */
export interface Tool {
  slug: string;
  name: string;
  summary: string;
  platform: string;
  license: string;
  repo: string;
}

export const VAMP: Tool = {
  slug: 'vamp',
  name: 'Vamp',
  summary: '520 KB native Mac screenshot, markup, and visual-diff MCP tool for coding agents. Free and MIT.',
  platform: 'macOS 15+',
  license: 'MIT',
  repo: 'https://github.com/TheAlexYao/vamp',
};

export const TOOLS: Tool[] = [VAMP];

export const TOOLS_DESCRIPTION = 'Free, open-source tools I build for working with coding agents. Read the code, install them, and change what you need.';

export const toolPath = (tool: Tool) => `/tools/${tool.slug}/`;
export const toolMdPath = (tool: Tool) => `/tools/${tool.slug}.md`;
export const toolUrl = (tool: Tool) => `${SITE}${toolPath(tool)}`;
