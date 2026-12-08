/**
 * Which site this is, from HUB_MODE in Vercel:
 * - unset or "learn" (default since 2026-12-08): the learning site. Only the explainers, the robot and the
 *   Play game are shown, with no sign-in. The other hub zones are hidden, not deleted.
 * - "preview": the full hub in testing and building mode. Pretend sign-in at /login, sample content only,
 *   nothing saved.
 * - "live": the full hub with sign-in, setup, the mentor console and the real team data.
 * Both "learn" and "preview" leave the database alone.
 */
const mode = () => (process.env.HUB_MODE || 'learn').trim().toLowerCase();
export const isPreview = () => mode() !== 'live';
export const isLearnOnly = () => mode() !== 'live' && mode() !== 'preview';
