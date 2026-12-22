/**
 * Developer tools: URL flags, the unlock-all key and the globals used by automated playtests.
 * True in `npm run dev` and `npm run build:dev`. A literal `false` in the store build, so the
 * code behind it is removed.
 */
declare const __DEV_TOOLS__: boolean;
