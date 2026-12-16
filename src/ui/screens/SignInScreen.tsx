import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '@amazon-devices/react-native-kepler';
import { JellyfinApi, serverAddressCandidates, type ClientInfo } from '../../core/api';
import type { AuthenticationResult, PublicSystemInfo } from '../../core/types';
import type { SavedSession } from '../../platform/storage';
import { FocusButton } from '../components/FocusButton';
import { describeError } from '../components/StatusView';
import { colors, font, px, space } from '../theme';

interface Props {
	client: ClientInfo;
	initialServer: string;
	onSignedIn: (session: SavedSession) => void;
}

/** How long to wait for each address tried when connecting. */
const CONNECT_TIMEOUT_MS = 6000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('The server took too long to answer.')), ms);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(cause) => {
				clearTimeout(timer);
				reject(cause);
			},
		);
	});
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
		const candidates = serverAddressCandidates(address);
		if (candidates.length === 0) {
			setError('Enter your server address, for example 192.168.1.20:8096.');
			return;
		}
		setBusy(true);
		setError(null);
		let firstError: unknown = null;
		try {
			// Try the likely addresses in turn (https:// first for a domain name, port 8096 for a
			// local address) and use the first one that answers as a Jellyfin server.
			for (const url of candidates) {
				try {
					const api = new JellyfinApi(url, client);
					const info = await withTimeout(api.getPublicSystemInfo(), CONNECT_TIMEOUT_MS);
					if (info?.Id) {
						onConnected(api, info);
						return;
					}
					firstError ??= new Error("That address answered, but it doesn't look like a Jellyfin server.");
				} catch (cause) {
					firstError ??= cause;
				}
			}
			setError(describeError(firstError));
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
					Enter the address you use to reach Jellyfin, such as 192.168.1.20 or jellyfin.example.com. You can
					leave out http:// and the port: Jellyfire tries the usual ones.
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
	const passwordField = useRef<FocusInputHandle>(null);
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
						onSubmit={() => passwordField.current?.open()}
						preferredFocus
					/>
					<FocusInput
						ref={passwordField}
						label="Password"
						value={password}
						onChangeText={setPassword}
						onSubmit={signIn}
						secure
						hint="Press select to type (leave empty if you have none)"
					/>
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

interface FocusInputHandle {
	/** Opens the keyboard for this field, as if select had been pressed on it. */
	open: () => void;
}

/**
 * A text field that only opens the on-screen keyboard when select is pressed.
 *
 * On Vega, a focused TextInput opens the full-screen keyboard straight away
 * (showSoftInputOnFocus is ignored), so moving onto a field, or a field having
 * focus when the screen opens, covered the screen before the person could see
 * what to enter. Until select is pressed this is a plain focusable box that
 * shows the label and the current value; the TextInput only exists while typing.
 */
const FocusInput = forwardRef<
	FocusInputHandle,
	{
		label: string;
		value: string;
		onChangeText: (text: string) => void;
		/** Called when the person finishes typing with the keyboard's Done/Next key. */
		onSubmit: () => void;
		secure?: boolean;
		keyboardType?: 'default' | 'url';
		preferredFocus?: boolean;
		/** Shown in the box while it's empty. */
		hint?: string;
	}
>(function FocusInput({ label, value, onChangeText, onSubmit, secure, keyboardType, preferredFocus, hint }, ref) {
	const [editing, setEditing] = useState(false);
	// After the keyboard closes with Back, put focus back on this box.
	const [refocus, setRefocus] = useState(false);
	const submitted = useRef(false);

	useImperativeHandle(ref, () => ({ open: () => setEditing(true) }), []);

	const shown = value ? (secure ? '\u2022'.repeat(value.length) : value) : (hint ?? 'Press select to type');

	return (
		<View style={styles.field}>
			<Text style={styles.label}>{label}</Text>
			{editing ? (
				<TextInput
					style={[styles.input, styles.inputFocused]}
					accessibilityLabel={label}
					value={value}
					onChangeText={onChangeText}
					onSubmitEditing={() => {
						submitted.current = true;
						setEditing(false);
						onSubmit();
					}}
					onBlur={() => {
						if (!submitted.current) {
							setRefocus(true);
						}
						submitted.current = false;
						setEditing(false);
					}}
					autoFocus
					secureTextEntry={secure}
					keyboardType={keyboardType ?? 'default'}
					autoCapitalize="none"
					autoCorrect={false}
					placeholderTextColor={colors.textFaint}
					selectionColor={colors.accent}
				/>
			) : (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`${label}${value && !secure ? `, ${value}` : ''}. Press select to type.`}
					onPress={() => setEditing(true)}
					onFocus={() => setRefocus(false)}
					hasTVPreferredFocus={preferredFocus || refocus}
					style={({ focused }) => [styles.input, styles.inputBox, focused && styles.inputFocused]}
				>
					<Text style={[styles.inputText, !value && styles.inputHint]} numberOfLines={1}>
						{shown}
					</Text>
				</Pressable>
			)}
		</View>
	);
});

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: colors.background },
	container: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space.xl },
	columns: { flexDirection: 'row', alignItems: 'flex-start' },
	form: { width: px(640) },
	title: { color: colors.text, fontSize: font.title, fontWeight: '700', marginBottom: space.md },
	description: { color: colors.textMuted, fontSize: font.body, lineHeight: px(34), marginBottom: space.lg },
	field: { marginBottom: space.md },
	label: { color: colors.textMuted, fontSize: font.body, marginBottom: space.xs },
	input: {
		height: px(64),
		borderWidth: px(3),
		borderColor: colors.surfaceRaised,
		borderRadius: px(8),
		paddingHorizontal: space.md,
		color: colors.text,
		backgroundColor: colors.surface,
		fontSize: font.large,
	},
	inputFocused: { borderColor: colors.accent },
	inputBox: { justifyContent: 'center' },
	inputText: { color: colors.text, fontSize: font.large },
	inputHint: { color: colors.textFaint },
	error: { color: colors.danger, fontSize: font.body, marginBottom: space.md },
	buttons: { flexDirection: 'row', marginTop: space.sm },
	gap: { width: space.md },
	quick: { width: px(520), marginLeft: space.xl, padding: space.lg, borderRadius: px(12), backgroundColor: colors.surface },
	quickTitle: { color: colors.text, fontSize: font.large, fontWeight: '600' },
	quickCode: { color: colors.accent, fontSize: px(88), fontWeight: '700', letterSpacing: px(12), marginVertical: space.md },
});
