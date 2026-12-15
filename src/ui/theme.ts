import { Dimensions, PixelRatio } from 'react-native';

export const colors = {
	background: '#0d0f14',
	surface: '#1a1d26',
	surfaceRaised: '#252936',
	text: '#ffffff',
	textMuted: '#b4b8c5',
	textFaint: '#7d8293',
	accent: '#00a4dc',
	accentDark: '#006f96',
	focusRing: '#ffffff',
	progress: '#00a4dc',
	watched: '#3fb950',
	danger: '#ff7b72',
	overlay: 'rgba(0, 0, 0, 0.72)',
};

/**
 * Every size in the app is written for a 1920 x 1080 screen and passed through
 * px(), which scales it to the window the app actually gets. Vega gives apps a
 * 960 x 540 window at 2x pixel scaling, so unscaled sizes came out twice as big.
 */
const DESIGN_WIDTH = 1920;
const windowWidth = Dimensions.get('window').width;
export const UI_SCALE = windowWidth > 0 ? windowWidth / DESIGN_WIDTH : 1;

/** Converts a size in the 1920 x 1080 design to the app's real layout units. */
export function px(size: number): number {
	return PixelRatio.roundToNearestPixel(size * UI_SCALE);
}

export const space = {
	xs: px(6),
	sm: px(12),
	md: px(20),
	lg: px(32),
	xl: px(56),
	/** Gap between the screen edge and content, kept inside TV overscan. */
	edge: px(72),
};

export const font = {
	small: px(20),
	body: px(24),
	large: px(30),
	title: px(40),
	hero: px(56),
};
