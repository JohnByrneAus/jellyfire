# Jellyfire

A native Jellyfin client for Fire TV devices that run **Vega OS** (such as the
Fire TV Stick 4K Select), where the official Android TV app can't be installed.

It's built with React Native for Vega and Amazon's W3C media player. It plays
video natively instead of showing a web page.

Jellyfire is **unofficial**: it isn't made by or affiliated with the
[Jellyfin](https://jellyfin.org) project or Amazon. You need your own Jellyfin
server (10.9 or newer).

- **Get it:** an Amazon Appstore release is being prepared. Until then, build
  and install it yourself (see [Building and installing](#building-and-installing)),
  which needs a computer and Developer Mode on the Fire TV.
- **Problems or ideas:** [open an issue](https://github.com/JohnByrneAus/jellyfire/issues).
  For playback problems, the device log helps a lot (see
  [Reading the device log](#reading-the-device-log)).
- **Privacy:** Jellyfire talks only to your Jellyfin server. See [PRIVACY.md](PRIVACY.md).
- **Tested on:** a Fire TV Stick 4K Select with Vega OS 2.1 only, so far.

## Status

**Version 0.1: running on a Fire TV Stick 4K Select (Vega OS 2.1). The
first-run checklist passes.**

- ✅ The whole app type-checks against Amazon's Vega SDK types.
- ✅ Builds with Vega SDK 2.0.15159 and installs on the device.
- ✅ 62 unit tests cover seeking, progress reporting, choosing how to play a
  file and which tracks, subtitles, the device profile, the server API and
  server addresses.
- ✅ 6 integration tests pass against a real Jellyfin 12.4 server: sign-in,
  browsing, direct play, audio-only conversion, saving resume points, marking
  watched and Next Up.
- ✅ On the device: Quick Connect sign-in, H.264 and HEVC (8- and 10-bit) direct
  play in MKV and MP4, converted streams (AVI), AC3, E-AC3, DTS and TrueHD
  audio (converted to AAC), scrubbing with trickplay thumbnails, pause and
  resume, resume points, Up Next, D-pad focus, and sign-in by password and
  Quick Connect. The whole first-run checklist below passes.

## What it does

**Picks up where you left off**
- The home screen has Continue Watching and Next Up rows. Pressing a card
  plays it straight away from your saved position.
- Your position is sent to the server every 10 seconds, on pause and seek, and
  when you stop. Any Jellyfin app then knows where you are.
- Episodes are marked watched when you finish them, and Next Up moves on.
- When an episode ends, an Up Next card counts down 10 seconds and plays the
  next one, across seasons. Select plays it now; Back stops.

**Remembers which episode you're up to**
- Series pages open on the season you're up to, with a "Resume S2:E5" or
  "Play S2:E5" button.
- Episodes show a ✓ when watched and a progress bar when part-watched.
- Movie and episode pages offer Resume, Play from start and Mark
  watched/unwatched.

**Seeking designed for the remote**

| Action | Result |
| --- | --- |
| Tap ◀ / ▶ | Back 10 s / forward 30 s. Quick taps add up into one jump. |
| Hold ◀ / ▶ | Scrub, getting faster the longer you hold (20×, 60×, 180×, 400×). |
| Rewind / fast-forward buttons | Same as ◀ / ▶. |
| While seeking | A preview picture of that moment, the target time and how far you're jumping. |
| Select | Jump now. Otherwise it jumps a moment after you let go. |
| Back | Cancel the seek and stay where you were. |
| Select (not seeking) / Play-Pause | Pause or resume. |

Preview pictures need Jellyfin's trickplay images (Dashboard → Libraries →
enable trickplay image extraction). Without them the seek bar still works,
just without the picture.

**Plays what the device can, converts the rest**
- Files the Fire TV can decode are streamed as they are (H.264 or HEVC video;
  AAC, FLAC, Opus, MP3 audio; in MKV, MP4, MOV or TS). AC3 and E-AC3 audio is
  converted to AAC, because the Fire TV sends it to HDMI as passthrough and the
  video doesn't start when the TV or receiver refuses it.
- Everything else is converted by the server into an MPEG-TS stream. Where
  possible only the audio is converted (for example DTS → AAC) and the video is
  copied, which is light on the server. Converted audio is always AAC: AC3 in a
  converted stream doesn't play on the Fire TV Stick 4K Select.
- Servers on plain `http://` work. Vega's media player refuses `http://` streams
  unless the app allows it, which `manifest.toml` does in its
  `[network-traffic-policy.cleartext]` section.
- Sign-in is by user name and password, or Quick Connect: a code appears on the
  TV and you approve it from the Jellyfin app on your phone, with no typing on
  the remote.

**Subtitles and audio tracks**
- Press ▼ during playback for the track menu: subtitles on the left (Off and
  every track), audio on the right. The current choice has a ✓.
- Text subtitles (SRT, WebVTT, MP4 `mov_text`, and `.srt` files next to the
  video) are drawn by the app. The server sends them as WebVTT.
- Styled ASS/SSA and picture subtitles (PGS, DVD) are marked "burned in": the
  server draws them into the picture, which means converting the video.
- Defaults follow your Jellyfin settings for subtitle mode and audio language.
  Subtitles that would need burning in are never turned on automatically.
- Finding or downloading subtitles is the server's job: Jellyfin reads the
  ones in the file or next to it, and its OpenSubtitles plugin can download
  more.

## Not done yet

- **Skip intro, search, music playback.** Later stages.
- **Searching for subtitles from the player.** Jellyfin can do this with its
  OpenSubtitles plugin; the app doesn't offer it yet.
- **Extra codecs (VP9, AV1).** Not claimed until tested on the device. A codec
  the hardware can't decode gives a black screen instead of a conversion. They
  can be switched on in `buildDeviceProfile({ extraVideoCodecs: [...] })`.
- **Faster seeking in converted streams.** Seeking (or changing audio track)
  in a stream the server converts starts a new stream. When the server copies
  the video, the new stream begins at the keyframe before the seek point while
  the audio starts exactly at it, and Vega's player only buffers 5 seconds: if
  the video runs further ahead than that, the player waits for audio forever.
  So such a stream that hasn't started after 8 seconds is asked for again with
  the video re-encoded, which starts both in step. With subtitles on, the video
  is re-encoded straight away, so they stay in step. HLS would avoid this, but
  needs a JavaScript player on Vega.

## Building and installing

You need a Linux (Ubuntu 20.04 or newer, Kubuntu included) or macOS computer,
and the Fire TV connected to it by USB while installing.

1. **Node.js 22.14 or newer.** [nvm](https://github.com/nvm-sh/nvm) is the
   easiest way: `nvm install 22`. If `~/.npmrc` sets a global `prefix`, nvm
   won't switch versions. Either remove that line, or put Node 22 first on your
   PATH for builds:
   `export PATH="$HOME/.nvm/versions/node/v22.24.0/bin:$PATH"`.
2. **The Vega SDK.** Follow Amazon's
   [install guide](https://developer.amazon.com/docs/vega/2.0/install-vega-sdk).
   It includes a one-line installer plus a few packages (`build-essential`,
   `jq`, `lz4`, Python development libraries). Run the installer in a real
   terminal, because it asks questions. Afterwards `vega --version` should
   print the SDK and CLI versions. Open a new terminal, or run
   `source ~/vega/env`, to get `vega` on your PATH.

   On Ubuntu newer than 24.04 the SDK's profiling tool (KeplerPerfCLI) crashes
   during install because it expects Python 3.8. Building and installing apps
   don't use it.
3. **Developer Mode on the Fire TV.** This needs a free Amazon developer
   account, and the Fire TV on the same network as the computer. See
   [Amazon's guide](https://developer.amazon.com/docs/vega/0.21/developer-mode).
   1. On the TV: Settings → My Fire TV → About, and press select on the device
      name 7 times.
   2. Back, then Developer options → Developer Mode → Continue. The TV shows a
      6-digit code.
   3. On the computer:

      ```bash
      vega devmode login                      # opens a browser; click Allow
      vega devmode enable-device --code 123456
      ```

      The device restarts. After that, `vega device list` shows it when it's
      connected by USB.
4. **Build and install:**

   ```bash
   npm ci
   npm run build:release
   vega device list
   vega device install-app --packagePath build/armv7-release/jellyfin-vega-client_armv7.vpkg
   vega device launch-app --appName io.github.johnbyrneaus.jellyfinclient.main
   ```

   The build makes a package for each processor type in
   `build/<arch>-release/`. The Fire TV Stick 4K Select needs `armv7`. To
   check another device, run `vega device run-cmd --command 'uname -m'`.
   If more than one device is connected, add `-d <serial>` after
   `vega device`.

### Reading the device log

The app's `console` output and the media player's messages are in the device
log. It only keeps a short recent window, so save it to a file while you test:

```bash
adb -s <serial> shell 'loggingctl log -f -o short_precise' > device.log
grep jellyfinclient device.log
```

`loggingctl log` with no options prints its help instead of the log. For
playback problems, search for `MEDIA_PLAYERV2`. Lines such as
`Failed to link pads` or `Invalid or insecure URI scheme` show why a stream
didn't start, even when the app got no error event.

### First run checklist

These are the things that couldn't be tested without a device:

Tested on a Fire TV Stick 4K Select with Vega OS 2.1:

- [x] The app installs and opens.
- [x] Sign-in by Quick Connect works.
- [x] Sign-in by password works, and Sign out (top right of Home) returns to
  the sign-in screen.
- [x] Focus moves sensibly with the D-pad on every screen.
- [x] Layout fits the screen. Vega gives apps a 960 x 540 window at 2x
  scaling, so every size goes through `px()` in `src/ui/theme.ts`, which
  scales the 1920 x 1080 design to the real window.
- [x] Sign-in fields open the keyboard only when select is pressed. On Vega a
  focused text field opens the full-screen keyboard at once, so fields are
  plain focusable boxes until then.
- [x] H.264 in MKV and MP4 plays with picture and sound (hardware-decoded).
- [x] HEVC in MKV plays, both 8-bit (Main) and 10-bit (Main 10), hardware-decoded.
- [x] A file the device can't play directly (AVI) plays after the server
  converts it. This needed AAC-only audio in converted streams.
- [x] DTS 5.1 and TrueHD 5.1 play. The server converts the audio to AAC.
- [x] AC3 5.1 and E-AC3 5.1 play. The Fire TV always sends them to HDMI as
  passthrough, and when the TV or receiver refuses them the video doesn't
  start. So they aren't direct played by default, and the server converts
  their audio to AAC. With a receiver that takes Dolby Digital, use
  `buildDeviceProfile({ extraAudioCodecs: ['ac3', 'eac3'] })`.
- [x] Holding ◀ / ▶ scrubs and jumps on release, so the remote sends key-up
  events.
- [x] Select and Play/Pause pause and resume. Vega's player sends no `pause`
  event, so the player screen keeps track of the paused state itself.
- [x] Trickplay thumbnails show while scrubbing. New Jellyfin servers only
  accept the token in image and stream URLs as `ApiKey`, not `api_key`, so the
  app sends both.
- [x] Resume works after leaving and reopening a video.
- [x] Up Next appears at the end of an episode, and plays the next one.
- [x] Subtitles: embedded SRT in MKV, MP4 `mov_text`, external `.srt` files
  and burned-in ASS all show, and stay in step after seeking.
- [x] Choosing another audio track carries on playing with that track.
- [x] Changing stream during playback (seeking a converted stream, changing
  audio, burning in subtitles) uses a new player each time: giving a playing
  VideoPlayer a new `src` crashed the app on Vega.

## Development

```bash
npm install
npm run check        # type-check and unit tests
npm start            # Metro server for development builds
```

The app icon, a bowl of jelly on fire, is drawn in `assets/image/icon.svg`.
After changing it, render the PNG the package uses:

```bash
rsvg-convert -w 512 -h 512 assets/image/icon.svg -o assets/image/icon.png
```

Integration tests run against a real server when these are set:

```bash
JELLYFIN_TEST_URL=http://192.168.1.20:8096 JELLYFIN_TEST_USER=me JELLYFIN_TEST_PASSWORD=secret npm test
```

They change watched state and resume points for that user, so use a test user.
Episodes in the test library must be longer than 5 minutes, because Jellyfin
doesn't keep resume points for shorter videos.

### Layout

| Path | What's there |
| --- | --- |
| `src/core/` | Plain TypeScript with no React Native, unit-tested: the API client, device profile, stream and track choice, subtitles (WebVTT), progress reporting, seek logic, trickplay maths. |
| `src/platform/` | Device storage (sign-in, device id). |
| `src/ui/` | Screens and components for the TV. |
| `src/ui/screens/PlayerScreen.tsx` | The player: Vega media player, remote handling, overlay, Up Next. |
| `test/` | Unit tests, plus `integration.test.ts` for a real server. |
| `store/` | Amazon Appstore listing text, submission checklist and images (`make-images.py` rebuilds them). |

Requires Jellyfin 10.9 or newer (tested with 12.4).

## Licence

Jellyfire is free software under the [GNU General Public License v3.0 or
later](LICENSE). Jellyfin is a trademark of the Jellyfin project; Fire TV and
Vega are trademarks of Amazon.
