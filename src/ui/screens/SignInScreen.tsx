import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { JellyfinApi, normaliseServerAddress, type ClientInfo } from '../../core/api';
import type { AuthenticationResult, PublicSystemInfo } from '../../core/types';
import type { SavedSession } from '../../platform/storage';
import { FocusButton } from '../components/FocusButton';
import { describeError } from '../components/StatusView';
import { colors, font, space } from '../theme';

interface Props {
	client: ClientInfo;
	initialServer: string;
	onSignedIn: (session: SavedSession) => void;
}

type Step = { name: 'server' } | { name: 'login'; api: JellyfinApi; info: PublicSystemInfo };

export function SignInScreen({ client, initialServer, onSignedIn }: Props) {
	const [step, setStep] = useState<Step>({ name: 'server' });

	if (step.name === 'server') {
		return (
			<ServerStep
				client={client}
				initialServer={initialServer}
				onConnected={(api, info) => setStep({ name: 'login', api, info })}
			/>
		);
	}
	return (
		<LoginStep
			api={step.api}
			info={step.info}
			onBack={() => setStep({ name: 'server' })}
			onSignedIn={(result) =>
				onSignedIn({
					serverUrl: step.api.serverUrl,
					serverName: step.info.ServerName,
					userId: result.User.Id,
					userName: result.User.Name,
					accessToken: result.AccessToken,
				})
			}
		/>
	);
}

function ServerStep({
	client,
	initialServer,
	onConnected,
}: {
	client: ClientInfo;
	initialServer: string;
	onConnected: (api: JellyfinApi, info: PublicSystemInfo) => void;
}) {
	const [address, setAddress] = useState(initialServer);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function connect() {
		const url = normaliseServerAddress(address);
		if (!url) {
			setError('Enter your server address, for example 192.168.1.20:8096.');
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const api = new JellyfinApi(url, client);
			const info = await api.getPublicSystemInfo();
			if (!info?.Id) {
				throw new Error("That address answered, but it doesn't look like a Jellyfin server.");
			}
			onConnected(api, info);
		} catch (cause) {
			setError(describeError(cause));
		} finally {
			setBusy(false);
		}
	}

	return (
		<ScrollView style={styles.screen} contentContainerStyle={styles.container}>
			<View style={styles.form}>
				<Text style={styles.title} accessibilityRole="header">
					Connect to your Jellyfin server
				</Text>
				<Text style={styles.description}>
					Enter the address you use to reach Jellyfin, such as 192.168.1.20 or jellyfin.example.com. Port 8096 is
					added if you leave it out.
				</Text>
				<FocusInput
					label="Server address"
					value={address}
					onChangeText={(text) => {
						setAddress(text);
						setError(null);
					}}
					onSubmit={connect}
					keyboardType="url"
					preferredFocus
				/>
				{error && <Text style={styles.error}>{error}</Text>}
				<FocusButton label="Connect" onPress={connect} loading={busy} />
			</View>
		</ScrollView>
	);
}

function LoginStep({
	api,
	info,
	onBack,
	onSignedIn,
}: {
	api: JellyfinApi;
	info: PublicSystemInfo;
	onBack: () => void;
	onSignedIn: (result: AuthenticationResult) => void;
}) {
	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [quickCode, setQuickCode] = useState<string | null>(null);
	const signedIn = useRef(false);
	// The parent passes a new callback each render; keep the latest without restarting Quick Connect.
	const onSignedInRef = useRef(onSignedIn);
	onSignedInRef.current = onSignedIn;

	// Quick Connect lets you approve this TV from the Jellyfin app or website on your phone, without typing a password.
	useEffect(() => {
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		async function poll(secret: string) {
			try {
				const state = await api.getQuickConnectState(secret);
				if (cancelled) {
					return;
				}
				if (state.Authenticated) {
					const result = await api.authenticateWithQuickConnect(secret);
					if (!cancelled && !signedIn.current) {
						signedIn.current = true;
						onSignedInRef.current(result);
					}
					return;
				}
			} catch {
				// The code expires after a few minutes; stop polling quietly and let the person use a password.
				if (!cancelled) {
					setQuickCode(null);
				}
				return;
			}
			timer = setTimeout(() => poll(secret), 3000);
		}

		(async () => {
			if (!(await api.isQuickConnectEnabled()) || cancelled) {
				return;
			}
			try {
				const start = await api.initiateQuickConnect();
				if (cancelled) {
					return;
				}
				setQuickCode(start.Code);
				poll(start.Secret);
			} catch {
				// Quick Connect is optional.
			}
		})();

		return () => {
			cancelled = true;
			if (timer) {
				clearTimeout(timer);
			}
		};
	}, [api]);

	async function signIn() {
		if (!username.trim()) {
			setError('Enter your user name.');
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const result = await api.authenticateByName(username.trim(), password);
			if (!signedIn.current) {
				signedIn.current = true;
				onSignedIn(result);
			}
		} catch (cause) {
			const status = (cause as { status?: number }).status;
			setError(status === 401 ? 'That user name or password is wrong.' : describeError(cause));
		} finally {
			setBusy(false);
		}
	}

	return (
		<ScrollView style={styles.screen} contentContainerStyle={styles.container}>
			<View style={styles.columns}>
				<View style={styles.form}>
					<Text style={styles.title} accessibilityRole="header">
						Sign in to {info.ServerName ?? 'Jellyfin'}
					</Text>
					<FocusInput
						label="User name"
						value={username}
						onChangeText={setUsername}
						onSubmit={signIn}
						preferredFocus
					/>
					<FocusInput label="Password" value={password} onChangeText={setPassword} onSubmit={signIn} secure />
					{error && <Text style={styles.error}>{error}</Text>}
					<View style={styles.buttons}>
						<FocusButton label="Sign in" onPress={signIn} loading={busy} />
						<View style={styles.gap} />
						<FocusButton label="Change server" onPress={onBack} variant="secondary" disabled={busy} />
					</View>
				</View>
				{quickCode && (
					<View style={styles.quick}>
						<Text style={styles.quickTitle}>Or use Quick Connect</Text>
						<Text style={styles.quickCode} accessibilityLabel={`Quick Connect code ${quickCode.split('').join(' ')}`}>
							{quickCode}
						</Text>
						<Text style={styles.description}>
							On your phone or computer, open Jellyfin, go to your profile, choose Quick Connect and enter this
							code. This screen signs in by itself.
						</Text>
					</View>
				)}
			</View>
		</ScrollView>
	);
}

function FocusInput({
	label,
	value,
	onChangeText,
	onSubmit,
	secure,
	keyboardType,
	preferredFocus,
}: {
	label: string;
	value: string;
	onChangeText: (text: string) => void;
	onSubmit: () => void;
	secure?: boolean;
	keyboardType?: 'default' | 'url';
	preferredFocus?: boolean;
}) {
	const [focused, setFocused] = useState(false);
	return (
		<View style={styles.field}>
			<Text style={styles.label}>{label}</Text>
			<TextInput
				style={[styles.input, focused && styles.inputFocused]}
				accessibilityLabel={label}
				value={value}
				onChangeText={onChangeText}
				onSubmitEditing={onSubmit}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				secureTextEntry={secure}
				keyboardType={keyboardType ?? 'default'}
				autoCapitalize="none"
				autoCorrect={false}
				// Keep the on-screen keyboard closed until the person presses select on the field.
				showSoftInputOnFocus={false}
				hasTVPreferredFocus={preferredFocus}
				placeholderTextColor={colors.textFaint}
				selectionColor={colors.accent}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: colors.background },
	container: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space.xl },
	columns: { flexDirection: 'row', alignItems: 'flex-start' },
	form: { width: 640 },
	title: { color: colors.text, fontSize: font.title, fontWeight: '700', marginBottom: space.md },
	description: { color: colors.textMuted, fontSize: font.body, lineHeight: 34, marginBottom: space.lg },
	field: { marginBottom: space.md },
	label: { color: colors.textMuted, fontSize: font.body, marginBottom: space.xs },
	input: {
		height: 64,
		borderWidth: 3,
		borderColor: colors.surfaceRaised,
		borderRadius: 8,
		paddingHorizontal: space.md,
		color: colors.text,
		backgroundColor: colors.surface,
		fontSize: font.large,
	},
	inputFocused: { borderColor: colors.accent },
	error: { color: colors.danger, fontSize: font.body, marginBottom: space.md },
	buttons: { flexDirection: 'row', marginTop: space.sm },
	gap: { width: space.md },
	quick: { width: 520, marginLeft: space.xl, padding: space.lg, borderRadius: 12, backgroundColor: colors.surface },
	quickTitle: { color: colors.text, fontSize: font.large, fontWeight: '600' },
	quickCode: { color: colors.accent, fontSize: 88, fontWeight: '700', letterSpacing: 12, marginVertical: space.md },
});
