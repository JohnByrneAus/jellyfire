# Submitting Jellyfire to the Amazon Appstore

Amazon's Vega docs: [app submission](https://developer.amazon.com/docs/vega/2.0/app-submission),
[testing before submission](https://developer.amazon.com/docs/vega/2.0/test-before-submission.html),
[app version](https://developer.amazon.com/docs/vega/2.0/app-version.html).

## 1. Version and build

Each submission needs a higher version **and** a higher build number than the
last one. Both come from `package.json`: `version` (for example `0.1.0`) and
`config.buildNumber` (a whole number: 1, 2, 3...).

```bash
npm run check
npm run build:release
vega exec vpt info build/armv7-release/jellyfin-vega-client_armv7.vpkg --json   # shows version and build_number
```

Upload the `.vpkg` files for each device type Amazon's console asks for. The
Fire TV Stick 4K Select uses `armv7`. The build also makes `aarch64` and
`x86_64` packages in `build/<arch>-release/`.

## 2. Test on a Fire TV Stick first

Amazon requires testing on a real device. Amazon's Vega test cases, plus the
Fire TV criteria that apply:

- [ ] Back on the home screen leaves the app. Back everywhere else goes to the
  previous screen or closes the menu. You never need the Home button to leave.
- [ ] Home during playback, then relaunch: no sound carries on after leaving,
  and the app opens normally. Leaving takes under 2 seconds.
- [ ] Switch to another app and back.
- [ ] Unplug HDMI during playback, plug it back in: playback pauses and resumes
  at the same position.
- [ ] Change the TV's input or turn the TV off and on during playback.
- [ ] Restart the Fire TV, then open the app.
- [ ] Pause a video and let the screensaver start: the video stays paused.
- [ ] Ask Alexa something during playback.
- [ ] Bluetooth headphones or speaker, if you have one: sound follows it.
- [ ] Everything works with the remote alone, and focus is always visible.
- [ ] Anything that takes more than a few seconds shows a loading indicator.
- [ ] Sign in to the demo server exactly as in the testing instructions in
  `listing.md` (demo.jellyfin.org/stable, user demo, no password), and play a
  film and an episode.

## 3. Images

All in `store/images/`. Regenerate with `python3 store/make-images.py .`.

| File | Console field | Size |
| --- | --- | --- |
| `fire-tv-icon-1280x720.png` | Fire TV app icon (required) | 1280 x 720, no transparency |
| `fire-tv-background-1920x1080.png` | Fire TV background (required) | 1920 x 1080, no transparency |
| `icon-512x512.png` | Large icon (required) | 512 x 512 |
| `icon-114x114.png` | Small icon (required) | 114 x 114 |
| `promo-1024x500.png` | Promotional image (optional) | 1024 x 500 |
| `screenshots/*.png` | Fire TV screenshots (3 to 10) | 1920 x 1080 |

## 4. Screenshots

Take them signed in to Jellyfin's demo server, whose films are freely licensed.
Don't use screenshots of your own library: films and shows belong to their
owners. With the Fire TV connected by USB, put the screen you want on the TV,
then:

```bash
adb -s <serial> shell 'gwsi-tool-screenshooter2 /tmp/shot.png'
adb -s <serial> pull /tmp/shot.png store/images/screenshots/01-home.png
adb -s <serial> shell 'rm /tmp/shot.png'
```

The picture of a playing video may come out black (protected video layer), but
the player's controls and subtitles are captured. A paused video with the seek
preview is a good one to try.

Suggested set: home screen, a film's page, a series page with episodes, the
player with the seek preview, the subtitles and audio menu, the sign-in screen
with Quick Connect.

## 5. Console fields

Everything else, including the testing instructions for Amazon's test team, is
in `listing.md`. The privacy policy URL is
<https://github.com/JohnByrneAus/jellyfire/blob/main/PRIVACY.md>, so the
repository must be public before you submit.
