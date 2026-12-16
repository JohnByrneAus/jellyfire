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
- [ ] Ask Alexa something during playback. (Skip this if you don't have Alexa:
  Jellyfire does nothing special with Alexa, and Vega's player pauses or
  lowers the sound by itself.)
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

Video frames are captured along with the app's controls. The seek preview is
hard to time: the capture takes a moment, so hold the button down until it's
done.

The set in `store/images/screenshots/` (taken 16 December 2026, signed in to the
demo server): home screen, a film's page (Caminandes, an open-licensed Blender
short), a series page, the player, and the sign-in screen with Quick Connect.
The demo server has no videos with subtitles, so there's no screenshot of the
subtitles menu. Pick films without famous faces or commercial cover art.

## 5. Console fields

Everything else, including the testing instructions for Amazon's test team, is
in `listing.md`. The privacy policy URL is
<https://github.com/JohnByrneAus/jellyfire/blob/main/PRIVACY.md>, so the
repository must be public before you submit.

## 6. Submit in the Amazon Developer Console

These steps were written before seeing the console, so button names may differ
slightly.

1. Go to <https://developer.amazon.com/apps-and-games/console> and choose
   **Sign in**.
2. Sign in with the **same Amazon developer account** you use for
   `vega devmode login`. Registration is free.
3. If the console asks you to finish your **account profile**, **verify your
   identity**, or fill in **tax and payment details**, do that first.
4. **Add a new app** and choose the **Fire TV / Vega OS** option. Vega apps go
   through the same submission steps as Fire OS apps.
5. Work through each step:
   - Text: copy it from `store/listing.md`.
   - Images and screenshots: use the files in `store/images/`, with the table in
     section 3 to match each file to its field.
   - App file: upload `build/armv7-release/jellyfin-vega-client_armv7.vpkg`. If
     the console asks for other device types, the `aarch64` and `x86_64`
     packages are in the other `build/<arch>-release/` folders.
6. On the release details step, paste the **testing instructions** from
   `listing.md` into the **Testing instructions** field. Amazon's reviewers use
   them to sign in to the demo server.

If the code has changed since the last build, run `npm run build:release`
(section 1) before uploading. If the console asks for something that isn't in
`listing.md`, write down what it asks and work out the answer before
submitting.
