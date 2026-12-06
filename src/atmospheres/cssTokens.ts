import type {resolveAtmosphere} from './engine';

type Tokens = ReturnType<typeof resolveAtmosphere>['tokens'];
const chrome = {
  none: ['none','none'],
  aero: ['var(--aero-chrome-gradient)','var(--aero-polish-gradient)'],
  liquid: ['var(--cyber-chrome)','var(--cyber-polish)'],
} as const;

export function cssTokenValues(tokens: Tokens) {
  const {palette, materials, geometry, typography, motion, lighting, shadows} = tokens ?? {};
  const [trim, polish] = materials?.chrome ? chrome[materials.chrome] : [];
  const rim = palette?.rim?.match(/[0-9a-f]{2}/gi)?.map(channel => parseInt(channel,16)).join(' ');
  return {
    '--token-rim': rim,
    '--token-chrome': trim,
    '--token-polish': polish,
    '--token-gloss': lighting?.gloss === undefined ? undefined : String(lighting.gloss / 100),
    '--token-depth': shadows?.depth === undefined ? undefined : String(shadows.depth / 100),
    '--token-display-radius': geometry?.displayRadius === undefined ? undefined : geometry.displayRadius + 'px',
    '--token-frame-radius': geometry?.frameRadius === undefined ? undefined : geometry.frameRadius + 'px',
    '--token-settings-title-size': typography?.settingsTitleSize === undefined ? undefined : typography.settingsTitleSize + 'px',
    '--token-settings-title-weight': typography?.settingsTitleWeight?.toString(),
    '--token-progress-duration': motion?.progressMs === undefined ? undefined : motion.progressMs + 'ms',
    '--token-progress-easing': motion?.progressEasing,
  };
}
