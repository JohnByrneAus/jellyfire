import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@amazon-devices/react-native-kepler';
import { colors, font, px, space } from '../theme';

interface Props {
	label: string;
	onPress: () => void;
	variant?: 'primary' | 'secondary';
	disabled?: boolean;
	loading?: boolean;
	hasTVPreferredFocus?: boolean;
	onFocus?: () => void;
	onBlur?: () => void;
}

export function FocusButton({
	label,
	onPress,
	variant = 'primary',
	disabled = false,
	loading = false,
	hasTVPreferredFocus,
	onFocus,
	onBlur,
}: Props) {
	const isDisabled = disabled || loading;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled: isDisabled, busy: loading }}
			disabled={isDisabled}
			onPress={onPress}
			onFocus={onFocus}
			onBlur={onBlur}
			hasTVPreferredFocus={hasTVPreferredFocus}
			style={({ focused }) => [
				styles.button,
				variant === 'secondary' && styles.secondary,
				focused && styles.focused,
				isDisabled && styles.disabled,
			]}
		>
			{({ focused }) => (
				<View style={styles.content}>
					{loading && <ActivityIndicator color={colors.text} style={styles.spinner} />}
					<Text style={[styles.label, focused && styles.focusedLabel]}>{label}</Text>
				</View>
			)}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	button: {
		minHeight: px(60),
		minWidth: px(200),
		borderRadius: px(8),
		backgroundColor: colors.accentDark,
		paddingHorizontal: space.lg,
		justifyContent: 'center',
		alignItems: 'center',
		borderWidth: px(3),
		borderColor: 'transparent',
	},
	secondary: { backgroundColor: colors.surfaceRaised },
	focused: { backgroundColor: colors.text, borderColor: colors.focusRing, transform: [{ scale: 1.05 }] },
	disabled: { opacity: 0.5 },
	content: { flexDirection: 'row', alignItems: 'center' },
	spinner: { marginRight: space.sm },
	label: { color: colors.text, fontSize: font.body, fontWeight: '600' },
	focusedLabel: { color: colors.background },
});
