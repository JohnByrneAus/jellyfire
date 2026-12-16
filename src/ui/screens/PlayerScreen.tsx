import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BackHandler, useTVEventHandler, type HWEvent } from '@amazon-devices/react-native-kepler';
import { KeplerVideoSurfaceView, VideoPlayer } from '@amazon-devices/react-native-w3cmedia';
import { cardTitles, findNextEpisode } from '../../core/display';
import { resumePositionSeconds, startPlayback, type PlaybackSession } from '../../core/playback';
import { ProgressReporter, type ReporterSession } from '../../core/progressReporter';
import { SeekController, type SeekDirection, type SeekSnapshot } from '../../core/seek';
import { audioTracks, cueTextAt, parseVtt, subtitleTracks, type Cue, type Track } from '../../core/subtitles';
import { formatClock } from '../../core/time';
import { pickTrickplay, trickplayFrame } from '../../core/trickplay';
import type { BaseItem, TrickplayInfo } from '../../core/types';
import { FocusButton } from '../components/FocusButton';
import { describeError, ErrorView } from '../components/StatusView';
import { useApp } from '../navigation';
import { colors, font, px, space } from '../theme';

const TICK_MS = 100;
const OVERLAY_MS = 4000;
const UP_NEXT_MS = 10_000;
/** How long a stream may take to start, including the server starting a conversion. */
const START_TIMEOUT_MS = 45_000;
/** How long a stream that starts part-way through may take before it's retried with the video re-encoded. */
const STALL_MS = 8000;
/** Ignore repeated key-downs for the same key within this window (remotes repeat while held). */
const KEY_REPEAT_MS = 1000;

interface Frame {
	position: number;
	duration: number;
	paused: boolean;
	buffering: boolean;
	seek: SeekSnapshot;
	/** The subtitle text to show now, or ''. */
	caption: string;
}

const IDLE_SEEK: SeekSnapshot = { active: false, target: 0, scrubbing: false, rate: 0, direction: 0 };

function reporterSession(session: PlaybackSession): ReporterSession {
	return {
		itemId: session.itemId,
		mediaSourceId: session.mediaSource.Id,
		playSessionId: session.playSessionId,
		playMethod: session.playMethod,
	};
}

export function PlayerScreen({ itemId, startOver }: { itemId: string; startOver?: boolean }) {
	const { api, profile, pop, replace } = useApp();
	const { width, height } = useWindowDimensions();

	const [item, setItem] = useState<BaseItem | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [frame, setFrame] = useState<Frame>({
		position: 0,
		duration: 0,
		paused: false,
		buffering: true,
		seek: IDLE_SEEK,
		caption: '',
	});
	const [overlayVisible, setOverlayVisible] = useState(true);
	const [upNext, setUpNext] = useState<{ item: BaseItem; deadline: number } | null>(null);
	const [trickplay, setTrickplay] = useState<{ width: number; info: TrickplayInfo; mediaSourceId: string } | null>(
		null,
	);

	const [tracks, setTracks] = useState<{ audio: Track[]; subtitles: Track[] }>({ audio: [], subtitles: [] });
	const [audioChoice, setAudioChoice] = useState<number | undefined>(undefined);
	const [subtitleChoice, setSubtitleChoice] = useState<number | null>(null);
	const [menuOpen, setMenuOpen] = useState(false);

	const player = useRef<VideoPlayer | null>(null);
	/** What the server is asked for when a stream (re)starts: the audio track and any burned-in subtitle. */
	const choice = useRef<{ audio?: number; burn?: number }>({});
	/** Cues of the subtitle track the app is drawing; empty when none. */
	const cues = useRef<Cue[]>([]);
	const subtitleRequest = useRef(0);
	const menuOpenRef = useRef(false);
	const session = useRef<PlaybackSession | null>(null);
	const reporter = useRef<ProgressReporter | null>(null);
	const itemRef = useRef<BaseItem | null>(null);
	const surfaceHandle = useRef<string | null>(null);
	/** While a seek or restart is in progress, the position to show and report. */
	const seekingTo = useRef<number | null>(null);
	const paused = useRef(false);
	const buffering = useRef(true);
	const ended = useRef(false);
	const overlayHideAt = useRef(Date.now() + OVERLAY_MS);
	const overlayRef = useRef(true);
	const upNextRef = useRef<{ item: BaseItem; deadline: number } | null>(null);
	const keyDowns = useRef<Record<string, number>>({});
	/** Fires if a newly loaded stream never starts. The player doesn't always send an error event when it gives up. */
	const startWatchdog = useRef<ReturnType<typeof setTimeout> | null>(null);

	const clearStartWatchdog = useCallback(() => {
		if (startWatchdog.current) {
			clearTimeout(startWatchdog.current);
			startWatchdog.current = null;
		}
	}, []);

	const currentPosition = useCallback((): number => {
		if (seekingTo.current !== null) {
			return seekingTo.current;
		}
		const s = session.current;
		const time = player.current?.currentTime ?? 0;
		return (s?.streamOffsetSeconds ?? 0) + (Number.isFinite(time) ? time : 0);
	}, []);

	const duration = useCallback((): number => {
		const known = session.current?.durationSeconds ?? 0;
		if (known > 0) {
			return known;
		}
		const fromPlayer = player.current?.duration ?? 0;
		return Number.isFinite(fromPlayer) ? fromPlayer : 0;
	}, []);

	const seek = useRef<SeekController | null>(null);
	if (!seek.current) {
		seek.current = new SeekController(currentPosition, duration);
	}

	const showOverlay = useCallback(() => {
		overlayHideAt.current = Date.now() + OVERLAY_MS;
		if (!overlayRef.current) {
			overlayRef.current = true;
			setOverlayVisible(true);
		}
	}, []);

	const hideOverlay = useCallback(() => {
		overlayRef.current = false;
		setOverlayVisible(false);
	}, []);

	const loadSource = useCallback(
		(next: PlaybackSession) => {
			const p = player.current;
			if (!p) {
				return;
			}
			session.current = next;
			if (next.initialSeekSeconds > 0) {
				seekingTo.current = next.initialSeekSeconds;
			} else if (next.seekRestartsStream && next.streamOffsetSeconds > 0) {
				seekingTo.current = next.streamOffsetSeconds;
			}
			streamStarted.current = false;
			buffering.current = true;
			clearStartWatchdog();
			startWatchdog.current = setTimeout(() => {
				startWatchdog.current = null;
				setError("The video didn't start. The server may be unreachable, or this device may not support the file.");
			}, START_TIMEOUT_MS);
			p.src = next.url;
			p.play();
		},
		[clearStartWatchdog],
	);

	/** Downloads a text subtitle track as WebVTT and starts drawing it. */
	const loadSubtitle = useCallback(
		async (index: number) => {
			const s = session.current;
			if (!s) {
				return;
			}
			const request = ++subtitleRequest.current;
			setSubtitleChoice(index);
			cues.current = [];
			try {
				const vtt = await api.getSubtitleVtt(s.itemId, s.mediaSource.Id, index);
				if (request === subtitleRequest.current) {
					cues.current = parseVtt(vtt);
				}
			} catch (cause) {
				console.warn(`Subtitle track ${index} failed to load`, cause);
			}
		},
		[api],
	);

	/** Listeners added to each player, so they can be removed when it's shut down. */
	const playerListeners = useRef(new WeakMap<VideoPlayer, [string, () => void][]>());
	/** Bumped by each stream restart, so an older restart that finishes late gives way. */
	const restartGeneration = useRef(0);
	/** False from loading a stream until it first plays. */
	const streamStarted = useRef(false);
	/** Retries a stalled part-way stream with the video re-encoded; see watchForStall. */
	const stallTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const leftScreen = useRef(false);

	/**
	 * Makes a player and listens to it. Every stream gets a new player: on Vega,
	 * giving a playing VideoPlayer a new src (to seek in a converted stream, change
	 * audio track or burn in subtitles) crashed the app.
	 */
	const createPlayer = useCallback(async (): Promise<VideoPlayer> => {
		const p = new VideoPlayer();
		await p.initialize();
		const listeners: [string, () => void][] = [];
		const on = (type: string, handler: () => void) => {
			p.addEventListener(type, handler);
			listeners.push([type, handler]);
		};
		on('loadedmetadata', () => {
			const target = seekingTo.current;
			const s = session.current;
			if (target !== null && s && !s.seekRestartsStream) {
				p.currentTime = target;
			}
		});
		on('seeked', () => {
			seekingTo.current = null;
		});
		on('waiting', () => {
			buffering.current = true;
		});
		on('playing', () => {
			clearStartWatchdog();
			buffering.current = false;
			paused.current = false;
			streamStarted.current = true;
			if (stallTimer.current) {
				clearTimeout(stallTimer.current);
				stallTimer.current = null;
			}
			const s = session.current;
			if (s?.seekRestartsStream && seekingTo.current !== null) {
				// A stream the server started part-way through: work out where the player's clock is
				// on the film's timeline, so subtitles, the clock and progress match the picture.
				const asked = seekingTo.current;
				const clock = Number.isFinite(p.currentTime) ? p.currentTime : 0;
				if (s.keepsVideoTimestamps) {
					// Audio and video were both re-encoded from the requested position, so the stream starts
					// exactly there. The clock (about 0.75 s on a Fire TV Stick 4K Select) is just how long the
					// player took to start. Use 0 if the player reports the film's own timestamps instead.
					s.streamOffsetSeconds = clock > 1 && Math.abs(clock - asked) < 2 ? 0 : asked;
				} else if (clock > 0.2 && clock < 30) {
					// Copied video starts at the keyframe before the requested position, which the app can't
					// know, so this is an estimate: up to one keyframe interval out. Restarts with subtitles on
					// re-encode the video instead (see restartAt), so subtitles stay in step.
					s.streamOffsetSeconds = asked - clock;
				}
				console.info(
					`Stream start: asked for ${asked.toFixed(2)}s, player clock ${clock.toFixed(2)}s, offset ${s.streamOffsetSeconds.toFixed(2)}s${s.keepsVideoTimestamps ? ' (kept timestamps)' : ''}`,
				);
				seekingTo.current = null;
			}
			const now = Date.now();
			reporter.current?.start(currentPosition(), now);
			reporter.current?.setPaused(false, currentPosition(), now);
		});
		on('pause', () => {
			paused.current = true;
			reporter.current?.setPaused(true, currentPosition(), Date.now());
			showOverlay();
		});
		on('ended', () => {
			handleEndedRef.current();
		});
		on('error', () => {
			clearStartWatchdog();
			const code = p.error?.code;
			setError(
				`Playback failed${code ? ` (error ${code})` : ''}. The video format may not be supported on this device.`,
			);
		});
		playerListeners.current.set(p, listeners);
		if (surfaceHandle.current) {
			p.setSurfaceHandle(surfaceHandle.current);
		}
		return p;
	}, [clearStartWatchdog, currentPosition, showOverlay]);

	/** Stops a player, detaches it from the video surface and frees its decoder. */
	const destroyPlayer = useCallback(async (p: VideoPlayer) => {
		for (const [type, handler] of playerListeners.current.get(p) ?? []) {
			p.removeEventListener(type, handler);
		}
		playerListeners.current.delete(p);
		try {
			p.pause();
			if (surfaceHandle.current) {
				p.clearSurfaceHandle(surfaceHandle.current);
			}
		} catch {
			// The player may already be torn down.
		}
		await p.deinitialize().catch(() => {});
	}, []);

	// ----- Start playback -----
	useEffect(() => {
		let cancelled = false;
		leftScreen.current = false;

		async function init() {
			const fullItem = await api.getItem(itemId);
			if (cancelled) {
				return;
			}
			itemRef.current = fullItem;
			setItem(fullItem);

			const first = await startPlayback(api, fullItem, profile, {
				startSeconds: resumePositionSeconds(fullItem, startOver),
			});
			if (cancelled) {
				return;
			}
			const subtitles = subtitleTracks(first.mediaSource);
			setTracks({ audio: audioTracks(first.mediaSource), subtitles });
			choice.current = { audio: first.audioStreamIndex };
			setAudioChoice(first.audioStreamIndex);

			const tp = pickTrickplay(fullItem, first.mediaSource.Id, 320);
			console.info(
				tp
					? `Trickplay: ${tp.width}px, ${tp.info.ThumbnailCount} thumbnails, ${tp.info.TileWidth}x${tp.info.TileHeight} per tile`
					: `Trickplay: none for this item (server sent ${Object.keys(fullItem.Trickplay ?? {}).length} sources)`,
			);
			if (tp) {
				setTrickplay({ ...tp, mediaSourceId: first.mediaSource.Id });
			}

			const p = await createPlayer();
			if (cancelled) {
				destroyPlayer(p);
				return;
			}
			player.current = p;
			reporter.current = new ProgressReporter(api, reporterSession(first), 10_000, (e) =>
				console.warn('Progress report failed', e),
			);
			loadSource(first);
			watchForStallRef.current(first);
			// The person's Jellyfin settings may turn a subtitle track on. Only tracks the app draws
			// are turned on automatically: burning one in makes the server convert the whole video.
			const preferred = subtitles.find((track) => track.index === first.defaultSubtitleIndex);
			if (preferred?.drawnByApp) {
				loadSubtitle(preferred.index);
			}
		}

		init().catch((cause) => {
			if (!cancelled) {
				setError(describeError(cause));
			}
		});

		return () => {
			cancelled = true;
			leftScreen.current = true;
			restartGeneration.current++;
			if (stallTimer.current) {
				clearTimeout(stallTimer.current);
				stallTimer.current = null;
			}
			clearStartWatchdog();
			const p = player.current;
			const position = currentPosition();
			// Reporting "stopped" also tells the server to end any conversion it was running for us.
			reporter.current?.stop(position);
			if (p) {
				destroyPlayer(p);
			}
			player.current = null;
		};
		// Everything else is read through refs; restart only for a new item.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [itemId]);

	/**
	 * Asks the server for a new stream starting at a position, with the current
	 * audio and burned-in subtitle choices. Used to seek in a converted stream and
	 * to change tracks. Switching the player to the new stream closes the old
	 * connection, which ends the old conversion.
	 */
	const restartAt = useCallback(
		async (target: number, options: { reencodeVideo?: boolean } = {}) => {
			const s = session.current;
			const fullItem = itemRef.current;
			if (!player.current || !s || !fullItem) {
				return;
			}
			const generation = ++restartGeneration.current;
			const stale = () => generation !== restartGeneration.current || leftScreen.current;
			seekingTo.current = target;
			buffering.current = true;
			try {
				const next = await startPlayback(api, fullItem, profile, {
					startSeconds: target,
					mediaSourceId: s.mediaSource.Id,
					audioStreamIndex: choice.current.audio,
					burnSubtitleIndex: choice.current.burn,
					// With subtitles drawn by the app, the stream must start exactly where asked, or they
					// run up to a keyframe interval out of step. Only re-encoding the video does that.
					reencodeVideo: options.reencodeVideo ?? cues.current.length > 0,
				});
				if (stale()) {
					return;
				}
				// Shut the old player down first: the decoder can only be used by one player at a time.
				const old = player.current;
				player.current = null;
				clearStartWatchdog();
				if (old) {
					await destroyPlayer(old);
				}
				const fresh = await createPlayer();
				if (stale()) {
					destroyPlayer(fresh);
					return;
				}
				player.current = fresh;
				reporter.current?.updateSession(reporterSession(next));
				loadSource(next);
				watchForStallRef.current(next);
				if (paused.current) {
					fresh.pause();
				}
				reporter.current?.seeked(target, Date.now());
			} catch (cause) {
				if (!stale()) {
					seekingTo.current = null;
					setError(describeError(cause));
				}
			}
		},
		[api, profile, loadSource, clearStartWatchdog, createPlayer, destroyPlayer],
	);

	/**
	 * When the server copies the video of a stream that starts part-way through,
	 * the video can run up to a keyframe interval ahead of the audio, and if that's
	 * more than the 5 seconds Vega's player buffers, it waits for audio forever. If
	 * such a stream hasn't started after STALL_MS, ask again with the video
	 * re-encoded, which starts both exactly in step (costlier for the server).
	 */
	const watchForStall = useCallback(
		(started: PlaybackSession) => {
			if (stallTimer.current) {
				clearTimeout(stallTimer.current);
				stallTimer.current = null;
			}
			if (!started.seekRestartsStream || started.streamOffsetSeconds <= 0 || started.keepsVideoTimestamps) {
				return;
			}
			const position = started.streamOffsetSeconds;
			stallTimer.current = setTimeout(() => {
				stallTimer.current = null;
				if (!streamStarted.current && session.current === started && !leftScreen.current) {
					console.info(`Stream at ${position.toFixed(2)}s hasn't started; asking again with the video re-encoded`);
					restartAt(position, { reencodeVideo: true });
				}
			}, STALL_MS);
		},
		[restartAt],
	);
	const watchForStallRef = useRef(watchForStall);
	watchForStallRef.current = watchForStall;

	// ----- Seeking -----
	const applySeek = useCallback(
		async (target: number) => {
			const p = player.current;
			const s = session.current;
			const fullItem = itemRef.current;
			if (!p || !s || !fullItem) {
				return;
			}
			const now = Date.now();
			ended.current = false;
			if (!s.seekRestartsStream) {
				seekingTo.current = target;
				p.currentTime = target;
				reporter.current?.seeked(target, now);
				return;
			}
			// A server-side conversion can't jump, so ask for a new stream starting at the target.
			await restartAt(target);
		},
		[restartAt],
	);

	// ----- Audio and subtitle tracks -----
	const closeMenu = useCallback(() => {
		menuOpenRef.current = false;
		setMenuOpen(false);
	}, []);

	const openMenu = useCallback(() => {
		menuOpenRef.current = true;
		setMenuOpen(true);
	}, []);

	/** null turns subtitles off. */
	const selectSubtitle = useCallback(
		(index: number | null) => {
			closeMenu();
			const track = tracks.subtitles.find((t) => t.index === index);
			const wasBurned = choice.current.burn !== undefined;
			if (!track) {
				subtitleRequest.current++;
				cues.current = [];
				setSubtitleChoice(null);
				choice.current.burn = undefined;
			} else if (track.drawnByApp) {
				choice.current.burn = undefined;
				loadSubtitle(track.index);
			} else {
				// Picture-based or styled subtitles: the server burns them into a converted stream.
				subtitleRequest.current++;
				cues.current = [];
				setSubtitleChoice(track.index);
				choice.current.burn = track.index;
				restartAt(currentPosition());
				return;
			}
			if (wasBurned) {
				// Back to a stream without burned-in subtitles; the file may play directly again.
				restartAt(currentPosition());
			}
		},
		[closeMenu, currentPosition, loadSubtitle, restartAt, tracks.subtitles],
	);

	const selectAudio = useCallback(
		(index: number) => {
			closeMenu();
			if (index === choice.current.audio) {
				return;
			}
			choice.current.audio = index;
			setAudioChoice(index);
			restartAt(currentPosition());
		},
		[closeMenu, currentPosition, restartAt],
	);

	const togglePause = useCallback(() => {
		const p = player.current;
		if (!p) {
			return;
		}
		// Record the new state here rather than waiting for the player's events: on
		// Vega, pause() doesn't send a 'pause' event, so a toggle that waited for it
		// kept calling pause() and the video could never be resumed.
		const nowPaused = !paused.current;
		if (nowPaused) {
			p.pause();
		} else {
			p.play();
		}
		paused.current = nowPaused;
		reporter.current?.setPaused(nowPaused, currentPosition(), Date.now());
		showOverlay();
	}, [currentPosition, showOverlay]);

	// ----- End of video and Up Next -----
	const handleEnded = useCallback(async () => {
		if (ended.current) {
			return;
		}
		ended.current = true;
		await reporter.current?.stop(duration());
		const fullItem = itemRef.current;
		const next = fullItem ? await findNextEpisode(api, fullItem).catch(() => null) : null;
		if (next) {
			const value = { item: next, deadline: Date.now() + UP_NEXT_MS };
			upNextRef.current = value;
			setUpNext(value);
		} else {
			pop();
		}
	}, [api, duration, pop]);

	const handleEndedRef = useRef(handleEnded);
	handleEndedRef.current = handleEnded;

	const playNext = useCallback(() => {
		const next = upNextRef.current;
		if (next) {
			upNextRef.current = null;
			replace({ name: 'player', itemId: next.item.Id });
		}
	}, [replace]);

	// ----- The tick: commits seeks, reports progress, refreshes the overlay -----
	useEffect(() => {
		const timer = setInterval(() => {
			const now = Date.now();
			const controller = seek.current;
			const commit = controller?.tick(now);
			if (commit !== null && commit !== undefined) {
				applySeek(commit);
			}
			const position = currentPosition();
			if (!ended.current) {
				reporter.current?.tick(position, now);
			}
			const pending = upNextRef.current;
			if (pending && now >= pending.deadline) {
				playNext();
			}
			const snapshot = controller?.snapshot(now) ?? IDLE_SEEK;
			if (
				overlayRef.current &&
				!paused.current &&
				!snapshot.active &&
				!menuOpenRef.current &&
				now > overlayHideAt.current
			) {
				hideOverlay();
			}
			setFrame((previous) => {
				const next: Frame = {
					position,
					duration: duration(),
					paused: paused.current,
					buffering: buffering.current,
					seek: snapshot,
					caption: cueTextAt(cues.current, position),
				};
				const changed =
					Math.abs(previous.position - next.position) >= 0.25 ||
					previous.duration !== next.duration ||
					previous.paused !== next.paused ||
					previous.buffering !== next.buffering ||
					previous.seek.active !== next.seek.active ||
					previous.seek.target !== next.seek.target ||
					previous.seek.rate !== next.seek.rate ||
					previous.caption !== next.caption;
				return changed ? next : previous;
			});
		}, TICK_MS);
		return () => clearInterval(timer);
	}, [applySeek, currentPosition, duration, hideOverlay, playNext]);

	// ----- Remote control -----
	const handleKey = useCallback(
		(event: HWEvent) => {
			const now = Date.now();
			const type = event.eventType;
			const action = event.eventKeyAction;
			const isDown = action === 0;
			const isUp = action === 1;
			const controller = seek.current;
			if (!controller || error || menuOpenRef.current) {
				return;
			}

			let direction: SeekDirection | 0 = 0;
			if (type === 'left' || type === 'rewind' || type === 'skip_backward') {
				direction = -1;
			} else if (type === 'right' || type === 'forward' || type === 'fast_forward' || type === 'skip_forward') {
				direction = 1;
			}

			if (direction !== 0) {
				if (upNextRef.current) {
					return;
				}
				showOverlay();
				if (isDown) {
					controller.keyDown(direction, now);
				} else if (isUp) {
					controller.keyUp(direction, now);
				} else {
					// No press/release information: treat it as a tap.
					controller.keyDown(direction, now);
					controller.keyUp(direction, now);
				}
				return;
			}

			// Other keys act once per press: on key-down, ignoring repeats while held.
			if (isUp) {
				delete keyDowns.current[type];
				return;
			}
			const last = keyDowns.current[type];
			keyDowns.current[type] = now;
			if (last !== undefined && now - last < KEY_REPEAT_MS) {
				return;
			}

			switch (type) {
				case 'select':
				case 'enter':
					if (upNextRef.current) {
						playNext();
					} else if (controller.snapshot().active) {
						const target = controller.commit();
						if (target !== null) {
							applySeek(target);
						}
					} else if (!overlayRef.current) {
						showOverlay();
					} else {
						togglePause();
					}
					break;
				case 'playpause':
				case 'play':
				case 'pause': {
					const target = controller.commit();
					if (target !== null) {
						applySeek(target);
					}
					togglePause();
					break;
				}
				case 'down':
				case 'menu':
					if (
						!upNextRef.current &&
						!controller.snapshot().active &&
						(tracks.audio.length > 1 || tracks.subtitles.length > 0)
					) {
						showOverlay();
						openMenu();
					} else {
						showOverlay();
					}
					break;
				case 'up':
				case 'info':
					showOverlay();
					break;
				default:
					break;
			}
		},
		[applySeek, error, openMenu, playNext, showOverlay, togglePause, tracks],
	);

	const handleKeyRef = useRef(handleKey);
	handleKeyRef.current = handleKey;
	useTVEventHandler((event) => handleKeyRef.current(event));

	useEffect(() => {
		const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
			if (menuOpenRef.current) {
				closeMenu();
				return true;
			}
			if (upNextRef.current) {
				upNextRef.current = null;
				setUpNext(null);
				pop();
				return true;
			}
			if (seek.current?.cancel()) {
				showOverlay();
				return true;
			}
			if (overlayRef.current && !paused.current && !error) {
				hideOverlay();
				return true;
			}
			pop();
			return true;
		});
		return () => subscription.remove();
	}, [closeMenu, error, hideOverlay, pop, showOverlay]);

	// ----- Surface -----
	const onSurfaceCreated = useCallback((handle: string) => {
		surfaceHandle.current = handle;
		player.current?.setSurfaceHandle(handle);
	}, []);

	const onSurfaceDestroyed = useCallback((handle: string) => {
		const p = player.current;
		if (p) {
			p.pause();
			p.clearSurfaceHandle(handle);
		}
		surfaceHandle.current = null;
	}, []);

	if (error) {
		return <ErrorView message={error} onRetry={pop} />;
	}

	const titles = item ? cardTitles(item) : null;
	const shownPosition = frame.seek.active ? frame.seek.target : frame.position;
	const fraction = frame.duration > 0 ? Math.min(1, shownPosition / frame.duration) : 0;

	return (
		<View style={styles.screen}>
			<VideoSurface width={width} height={height} onCreated={onSurfaceCreated} onDestroyed={onSurfaceDestroyed} />

			{frame.buffering && !frame.paused && (
				<View style={styles.center} pointerEvents="none">
					<ActivityIndicator size="large" color={colors.text} />
				</View>
			)}

			{overlayVisible && !upNext && (
				<View style={styles.overlay} pointerEvents="none">
					<View style={styles.top}>
						{titles && (
							<>
								<Text style={styles.title} numberOfLines={1}>
									{titles.title}
								</Text>
								{item?.Type === 'Episode' && (
									<Text style={styles.subtitle} numberOfLines={1}>
										{titles.subtitle}
									</Text>
								)}
							</>
						)}
					</View>

					{frame.paused && !frame.seek.active && (
						<View style={styles.center}>
							<View style={styles.pauseBadge}>
								<Text style={styles.pauseText}>❚❚</Text>
							</View>
						</View>
					)}

					<View style={styles.bottom}>
						{frame.seek.active && (
							<SeekPreview
								fraction={fraction}
								barWidth={width - space.edge * 2}
								target={frame.seek.target}
								delta={frame.seek.target - frame.position}
								rate={frame.seek.rate}
								trickplay={trickplay}
								itemId={itemId}
							/>
						)}
						<View style={styles.track}>
							<View style={[styles.fill, { width: `${fraction * 100}%` }, frame.seek.active && styles.fillSeeking]} />
						</View>
						<View style={styles.times}>
							<Text style={styles.time}>{formatClock(shownPosition)}</Text>
							<Text style={styles.hint}>
								{frame.seek.active
									? 'Select to jump  ·  Back to cancel'
									: `◀ 10s  ·  30s ▶  ·  Hold to scrub${
											tracks.audio.length > 1 || tracks.subtitles.length > 0 ? '  ·  ▼ Audio & subtitles' : ''
										}`}
							</Text>
							<Text style={styles.time}>-{formatClock(Math.max(0, frame.duration - shownPosition))}</Text>
						</View>
					</View>
				</View>
			)}

			{frame.caption !== '' && !upNext && (
				<View style={[styles.captionArea, overlayVisible && styles.captionAreaRaised]} pointerEvents="none">
					<Text style={styles.caption}>{frame.caption}</Text>
				</View>
			)}

			{menuOpen && (
				<TrackMenu
					tracks={tracks}
					audioChoice={audioChoice}
					subtitleChoice={subtitleChoice}
					onAudio={selectAudio}
					onSubtitle={selectSubtitle}
				/>
			)}

			{upNext && <UpNextCard item={upNext.item} deadline={upNext.deadline} />}
		</View>
	);
}

/**
 * Audio and subtitle choices, opened with ▼ during playback. The focus engine
 * moves between the buttons; Back closes it.
 */
function TrackMenu({
	tracks,
	audioChoice,
	subtitleChoice,
	onAudio,
	onSubtitle,
}: {
	tracks: { audio: Track[]; subtitles: Track[] };
	audioChoice: number | undefined;
	subtitleChoice: number | null;
	onAudio: (index: number) => void;
	onSubtitle: (index: number | null) => void;
}) {
	const mark = (selected: boolean, label: string) => (selected ? `✓  ${label}` : label);
	return (
		<View style={styles.menu}>
			<View style={styles.menuColumn}>
				<Text style={styles.menuHeading}>Subtitles</Text>
				<ScrollView>
					<View style={styles.menuItem}>
						<FocusButton
							label={mark(subtitleChoice === null, 'Off')}
							variant="secondary"
							onPress={() => onSubtitle(null)}
							hasTVPreferredFocus={subtitleChoice === null}
						/>
					</View>
					{tracks.subtitles.map((track) => (
						<View key={track.index} style={styles.menuItem}>
							<FocusButton
								label={mark(
									subtitleChoice === track.index,
									track.drawnByApp ? track.label : `${track.label} (burned in)`,
								)}
								variant="secondary"
								onPress={() => onSubtitle(track.index)}
								hasTVPreferredFocus={subtitleChoice === track.index}
							/>
						</View>
					))}
				</ScrollView>
			</View>
			{tracks.audio.length > 1 && (
				<View style={styles.menuColumn}>
					<Text style={styles.menuHeading}>Audio</Text>
					<ScrollView>
						{tracks.audio.map((track) => (
							<View key={track.index} style={styles.menuItem}>
								<FocusButton
									label={mark(audioChoice === track.index, track.label)}
									variant="secondary"
									onPress={() => onAudio(track.index)}
								/>
							</View>
						))}
					</ScrollView>
				</View>
			)}
		</View>
	);
}

/** Kept separate and memoised so the 10-per-second overlay updates don't touch the video surface. */
const VideoSurface = memo(function VideoSurface({
	width,
	height,
	onCreated,
	onDestroyed,
}: {
	width: number;
	height: number;
	onCreated: (handle: string) => void;
	onDestroyed: (handle: string) => void;
}) {
	return (
		<View style={[styles.surface, { width, height }]}>
			<KeplerVideoSurfaceView
				style={styles.surfaceView}
				scalingmode="fit"
				onSurfaceViewCreated={onCreated}
				onSurfaceViewDestroyed={onDestroyed}
			/>
		</View>
	);
});

function SeekPreview({
	fraction,
	barWidth,
	target,
	delta,
	rate,
	trickplay,
	itemId,
}: {
	fraction: number;
	barWidth: number;
	target: number;
	delta: number;
	rate: number;
	trickplay: { width: number; info: TrickplayInfo; mediaSourceId: string } | null;
	itemId: string;
}) {
	const { api } = useApp();
	const previewWidth = px(384);
	const tile = trickplay ? trickplayFrame(trickplay.width, trickplay.info, target) : null;
	const scale = tile ? previewWidth / tile.thumbWidth : 1;
	const previewHeight = tile ? Math.round(tile.thumbHeight * scale) : 0;
	const left = Math.min(Math.max(0, fraction * barWidth - previewWidth / 2), barWidth - previewWidth);
	const sign = delta >= 0 ? '+' : '-';

	return (
		<View style={[styles.preview, { left, width: previewWidth }]}>
			{tile && trickplay && (
				<View style={[styles.previewImageFrame, { width: previewWidth, height: previewHeight }]}>
					<Image
						source={{ uri: api.trickplayTileUrl(itemId, trickplay.mediaSourceId, trickplay.width, tile.tileIndex) }}
						style={{
							position: 'absolute',
							width: tile.tileImageWidth * scale,
							height: tile.tileImageHeight * scale,
							left: -tile.x * scale,
							top: -tile.y * scale,
						}}
						onError={(e) =>
							console.warn(
								`Trickplay tile ${tile.tileIndex} failed to load: ${JSON.stringify(e.nativeEvent?.error ?? '')}`,
							)
						}
					/>
				</View>
			)}
			<Text style={styles.previewTime}>{formatClock(target)}</Text>
			<Text style={styles.previewDelta}>
				{sign}
				{formatClock(Math.abs(delta))}
				{rate > 0 ? `   ${rate}×` : ''}
			</Text>
		</View>
	);
}

function UpNextCard({ item, deadline }: { item: BaseItem; deadline: number }) {
	const { api } = useApp();
	const [secondsLeft, setSecondsLeft] = useState(Math.ceil((deadline - Date.now()) / 1000));
	useEffect(() => {
		const timer = setInterval(() => setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 250);
		return () => clearInterval(timer);
	}, [deadline]);
	const { title, subtitle } = cardTitles(item);
	const image = item.ImageTags?.Primary
		? api.imageUrl(item.Id, 'Primary', { tag: item.ImageTags.Primary, maxWidth: 640 })
		: null;
	return (
		<View style={styles.upNext}>
			{image && <Image source={{ uri: image }} style={styles.upNextImage} resizeMode="cover" />}
			<View style={styles.upNextText}>
				<Text style={styles.upNextLabel}>Up next in {secondsLeft}s</Text>
				<Text style={styles.upNextTitle} numberOfLines={1}>
					{subtitle}
				</Text>
				<Text style={styles.upNextSeries} numberOfLines={1}>
					{title}
				</Text>
				<Text style={styles.hint}>Select to play now · Back to stop</Text>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: '#000' },
	surface: { position: 'absolute', top: 0, left: 0, backgroundColor: '#000' },
	surfaceView: { flex: 1, zIndex: 0 },
	center: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center' },
	overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
	top: {
		paddingHorizontal: space.edge,
		paddingTop: space.lg,
		paddingBottom: space.xl,
		backgroundColor: 'rgba(0,0,0,0.55)',
	},
	title: { color: colors.text, fontSize: font.title, fontWeight: '700' },
	subtitle: { color: colors.textMuted, fontSize: font.large, marginTop: space.xs },
	pauseBadge: {
		width: px(140),
		height: px(140),
		borderRadius: px(70),
		backgroundColor: colors.overlay,
		justifyContent: 'center',
		alignItems: 'center',
	},
	pauseText: { color: colors.text, fontSize: px(56) },
	bottom: {
		paddingHorizontal: space.edge,
		paddingBottom: space.xl,
		paddingTop: space.lg,
		backgroundColor: 'rgba(0,0,0,0.55)',
	},
	track: { height: px(10), borderRadius: px(5), backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
	fill: { height: '100%', backgroundColor: colors.progress },
	fillSeeking: { backgroundColor: colors.text },
	times: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.sm },
	time: { color: colors.text, fontSize: font.body, fontVariant: ['tabular-nums'] },
	hint: { color: colors.textFaint, fontSize: font.small },
	preview: { position: 'absolute', bottom: px(150), alignItems: 'center' },
	captionArea: { position: 'absolute', left: space.edge, right: space.edge, bottom: px(80), alignItems: 'center' },
	captionAreaRaised: { bottom: px(220) },
	caption: {
		color: colors.text,
		fontSize: px(44),
		lineHeight: px(58),
		textAlign: 'center',
		backgroundColor: 'rgba(0, 0, 0, 0.6)',
		paddingHorizontal: space.md,
		paddingVertical: space.xs,
		borderRadius: px(6),
	},
	menu: {
		position: 'absolute',
		top: space.xl,
		right: space.edge,
		bottom: space.xl,
		flexDirection: 'row',
		padding: space.lg,
		borderRadius: px(16),
		backgroundColor: 'rgba(13, 15, 20, 0.92)',
	},
	menuColumn: { width: px(560), marginHorizontal: space.sm },
	menuHeading: { color: colors.text, fontSize: font.large, fontWeight: '700', marginBottom: space.md },
	menuItem: { marginBottom: space.sm, alignItems: 'flex-start' },
	previewImageFrame: {
		overflow: 'hidden',
		borderRadius: px(8),
		borderWidth: px(3),
		borderColor: colors.text,
		backgroundColor: '#000',
		marginBottom: space.sm,
	},
	previewTime: { color: colors.text, fontSize: font.large, fontWeight: '700', fontVariant: ['tabular-nums'] },
	previewDelta: { color: colors.textMuted, fontSize: font.body, fontVariant: ['tabular-nums'] },
	upNext: {
		position: 'absolute',
		right: space.edge,
		bottom: space.xl,
		width: px(820),
		flexDirection: 'row',
		backgroundColor: colors.overlay,
		borderRadius: px(12),
		overflow: 'hidden',
	},
	upNextImage: { width: px(320), height: px(180) },
	upNextText: { flex: 1, padding: space.md, justifyContent: 'center' },
	upNextLabel: { color: colors.accent, fontSize: font.body, fontWeight: '600' },
	upNextTitle: { color: colors.text, fontSize: font.large, fontWeight: '600', marginTop: space.xs },
	upNextSeries: { color: colors.textMuted, fontSize: font.body, marginBottom: space.sm },
});
