# Amazon Appstore listing

Text for the Amazon Developer Console. All fields are plain text. Keep the
wording clear that Jellyfire is unofficial: it isn't made by or affiliated with
the Jellyfin project or Amazon.

## Title

Jellyfire

## Short description

(Fire TV shows the first 200 characters.)

Watch your own Jellyfin media server on your Fire TV. Pick up where you left
off, follow your shows with Next Up, and seek easily with the remote. Unofficial
Jellyfin app.

## Long description

Jellyfire is a native app for watching your own Jellyfin media server on Fire TV
devices that run Vega OS, such as the Fire TV Stick 4K Select.

You need a Jellyfin server (version 10.9 or newer) with your own films and TV
shows. Jellyfin is free, open-source media server software that you run on your
own computer or NAS. Jellyfire doesn't include any films or shows.

PICK UP WHERE YOU LEFT OFF
- Continue Watching and Next Up rows on the home screen.
- Your position is saved on your server, so any Jellyfin app knows where you are.
- Episodes are marked watched when you finish them, and Up Next counts down to
  the next one.

DESIGNED FOR THE REMOTE
- Tap left or right to skip back 10 seconds or forward 30. Hold to scrub, faster
  the longer you hold, with preview pictures of where you'll land.
- Subtitles and audio tracks from the down button during playback.

PLAYS WHAT YOUR FIRE TV CAN, CONVERTS THE REST
- H.264 and HEVC video play directly. Anything else is converted by your server,
  often only the audio, which is light on the server.
- Subtitles in the file or next to it, including styled and picture subtitles.

EASY SIGN-IN
- Sign in with a user name and password, or with Quick Connect: a code appears
  on the TV and you approve it from the Jellyfin app on your phone.

PRIVATE
- Jellyfire talks only to your Jellyfin server. No ads, no tracking, no
  accounts of its own.

Jellyfire is open source (GPL-3.0) and unofficial: it isn't made by or
affiliated with the Jellyfin project. Source code and bug reports:
github.com/JohnByrneAus/jellyfire

## Feature bullets (if the console asks for them)

- Continue Watching and Next Up, synced with your Jellyfin server
- Remote-friendly seeking with preview pictures
- Subtitles and audio track choice
- Sign in with password or Quick Connect
- No ads, no tracking

## Keywords

jellyfin, media server, home media, personal media, nas, movies, tv shows,
video player, open source

## Category

Movies & TV, or the console's closest video or media category.

## Price and availability

Free. All countries where the Amazon Appstore for Fire TV is available.

## Content rating questionnaire

Jellyfire shows whatever is on the user's own server and has no content of its
own. Answer the questionnaire for the app itself (no violence, nudity and so on
in the app), and say yes to any question about user-provided content or
unrestricted web access if one applies: it plays media from a server the user
chooses.

## Privacy policy

URL: https://github.com/JohnByrneAus/jellyfire/blob/main/PRIVACY.md

Does the app collect user data? Answer according to the console's definitions.
Jellyfire stores a sign-in token and device ID on the device and sends viewing
progress only to the user's own server, never to the developer or third
parties. See PRIVACY.md.

## Testing instructions (for Amazon's test team)

Jellyfire needs a Jellyfin media server. Please use Jellyfin's public demo
server:

1. Open Jellyfire. On "Connect to your Jellyfin server", select the address
   field, type demo.jellyfin.org/stable and choose Connect.
2. Select User name, type demo, and choose Next. Leave the password empty.
   Choose Sign in.
3. The home screen shows the demo server's libraries. Open Movies or Shows and
   play any item.

During playback: left and right skip 10/30 seconds (hold to scrub), select
pauses, down opens subtitles and audio tracks, back returns.

Sign out is at the top right of the home screen (press up from the first row,
then select twice).

The demo server is run by the Jellyfin project and is reset regularly. If it's
unavailable, any Jellyfin 10.9 or newer server works.

## Release notes (version 0.1.0)

First release.
