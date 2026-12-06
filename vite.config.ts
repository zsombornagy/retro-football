import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

function git(args: string): string {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

// Shown on the title screen so you can tell which build you're playing:
// the package version, the git commit it was built from, and the build date.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const commit = git('rev-parse --short HEAD') || (process.env.GITHUB_SHA ?? '').slice(0, 7) || 'unknown';
const date = new Date().toISOString().slice(0, 10);

export default defineConfig(({ command }) => ({
  // Relative base so the build works from any sub-path (e.g. GitHub Pages project sites).
  base: './',
  define: {
    __BUILD_INFO__: JSON.stringify(command === 'serve' ? `V${version} ${commit} DEV` : `V${version} ${commit} ${date}`),
  },
}));
