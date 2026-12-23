import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.alexyao.me',
  // Every page is built to static HTML and served by Vercel.
  output: 'static',
  build: { format: 'directory' },
  markdown: {
    // Colours come from CSS variables in src/styles/global.css so code
    // blocks follow the light and dark themes.
    shikiConfig: { theme: 'css-variables', wrap: false },
  },
});
