import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, font, px, space } from '../theme';
import { FocusButton } from './FocusButton';

export function Loading({ label }: { label?: string }) {
	return (
		<View style={styles.center}>
			<ActivityIndicator size="large" color={colors.accent} />
			{label ? <Text style={styles.label}>{label}</Text> : null}
		</View>
	);
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
	return (
		<View style={styles.center}>
			<Text style={styles.error} accessibilityRole="alert">
				{message}
			</Text>
			{onRetry && <FocusButton label="Try again" onPress={onRetry} hasTVPreferredFocus />}
		</View>
	);
}

export function describeError(error: unknown): string {
	if (error && typeof error === 'object' && 'status' in error) {
		const status = (error as { status: number }).status;
		if (status === 401) {
			return 'Your sign-in has expired. Please sign in again.';
		}
		return `The server returned an error (HTTP ${status}).`;
	}
	if (error instanceof Error) {
		if (/network request failed|failed to fetch/i.test(error.message)) {
			return "Couldn't reach the server. Check it's running and the address is right.";
		}
		return error.message;
	}
	return 'Something went wrong.';
}

const styles = StyleSheet.create({
	center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.xl, backgroundColor: colors.background },
	label: { color: colors.textMuted, fontSize: font.body, marginTop: space.md },
	error: { color: colors.danger, fontSize: font.large, textAlign: 'center', marginBottom: space.lg, maxWidth: px(1100) },
});
