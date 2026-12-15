# Jellyfin Client for Vega

A native Jellyfin client for Fire TV devices that run **Vega OS** (such as the
Fire TV Stick 4K Select), where the official Android TV app can't be installed.

It's built with React Native for Vega and Amazon's W3C media player. It plays
video natively instead of showing a web page.

## Status

**Version 0.1: written and tested off-device, not yet run on a Fire TV.**

- ✅ The whole app type-checks against Amazon's Vega SDK types.
- ✅ The JavaScript and Hermes bundles build with the Vega build tools.
- ✅ 44 unit tests cover seeking, progress reporting, choosing how to play a
  file, and the server API.
- ✅ 6 integration tests pass against a real Jellyfin 12.4 server: sign-in,
  browsing, direct play, audio-only conversion, saving resume points, marking
  watched and Next Up.
- ❓ Not yet run on a device. The first install will probably turn up layout
  and remote-control details to fix.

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
  AAC, AC3, E-AC3, FLAC, Opus, MP3 audio; in MKV, MP4, MOV or TS).
- Everything else is converted by the server. Where possible only the audio is
  converted (for example DTS → AAC) and the video is copied, which is light on
  the server.
- Sign-in is by user name and password, or Quick Connect: a code appears on the
  TV and you approve it from the Jellyfin app on your phone, with no typing on
  the remote.

## Not done yet

- **Subtitles and audio track choice.** Subtitles are switched off for now.
  That's stage 4.
- **Skip intro, search, music playback.** Later stages.
- **Extra codecs (VP9, AV1).** Not claimed until tested on the device. A codec
  the hardware can't decode gives a black screen instead of a conversion. They
  can be switched on in `buildDeviceProfile({ extraVideoCodecs: [...] })`.
- **Seeking in converted streams.** This restarts the stream at the new
  position, so it takes a second or two longer than seeking a file played
  directly.

## Building and installing

You need a Linux (Ubuntu 20.04 or newer, Kubuntu included) or macOS computer,
and the Fire TV connected to it by USB while installing.

1. **Node.js 22.14 or newer.** [nvm](https://github.com/nvm-sh/nvm) is the
   easiest way: `nvm install 22`.
2. **The Vega SDK.** Follow Amazon's
   [install guide](https://developer.amazon.com/docs/vega/2.0/install-vega-sdk).
   It includes a one-line installer plus a few packages (`build-essential`,
   `jq`, `lz4`, Python development libraries).
3. **Developer Mode on the Fire TV.** This needs a free Amazon developer
   account. Register the device and turn on Developer Mode, following
   [Amazon's guide](https://developer.amazon.com/docs/vega/0.21/run-apps.html).
   In short: Settings → My Fire TV → About, press select on the device name
   7 times, then follow the prompts.
4. **Build and install:**

   ```bash
   npm ci
   npm run build:release
   vega device list
   vega run-app build/<path-to>.vpkg io.github.johnbyrneaus.jellyfinclient.main
   ```

   The build prints where it put the `.vpkg` file.

### First run checklist

These are the things that couldn't be tested without a device:

- [ ] The app installs and opens (if the build rejects `manifest.toml`, the error names the line).
- [ ] Sign-in works, both by password and by Quick Connect.
- [ ] Focus moves sensibly with the D-pad on every screen.
- [ ] A normal H.264 MKV plays with picture and sound.
- [ ] An HEVC (x265) file plays.
- [ ] A file with DTS or TrueHD audio plays (audio converted by the server).
- [ ] Holding ◀ / ▶ scrubs and releasing stops it (this depends on the remote sending key-up events).
- [ ] Resume works after leaving and reopening a video.
- [ ] Up Next appears at the end of an episode.

## Development

```bash
npm install
npm run check        # type-check and unit tests
npm start            # Metro server for development builds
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
| `src/core/` | Plain TypeScript with no React Native, unit-tested: the API client, device profile, stream choice, progress reporting, seek logic, trickplay maths. |
| `src/platform/` | Device storage (sign-in, device id). |
| `src/ui/` | Screens and components for the TV. |
| `src/ui/screens/PlayerScreen.tsx` | The player: Vega media player, remote handling, overlay, Up Next. |
| `test/` | Unit tests, plus `integration.test.ts` for a real server. |

Requires Jellyfin 10.9 or newer (tested with 12.4).
