import { defineConfig } from 'vitest/config';
// One ID per `npm run dev` process, so the app can forget the saved role on a fresh start.
// Kept on globalThis so a config reload in the same process does not change it.
const devSession = ((globalThis as { __facultyplanDevSession?: string }).__facultyplanDevSession ??= String(Date.now()));
export default defineConfig(({ command, isPreview, mode }) => ({
  define: { __DEV_SESSION__: JSON.stringify(command === 'serve' && !isPreview && mode !== 'test' ? devSession : '') },
  test: { include: ['tests/**/*.test.ts'] },
}));
