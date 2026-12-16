# Jellyfire privacy policy

_Last updated: 16 December 2026_

Jellyfire is an unofficial app for watching your own media from a
[Jellyfin](https://jellyfin.org) server on Fire TV devices that run Vega OS. It
is not made by or affiliated with the Jellyfin project or Amazon.

## The short version

Jellyfire talks only to the Jellyfin server you sign in to. It has no accounts
of its own, no advertising, no analytics and no tracking, and it doesn't send
anything about you to the developer or anyone else.

## What Jellyfire stores on your Fire TV

- The address of your Jellyfin server.
- Your Jellyfin user name, user ID and the access token the server gives the
  app when you sign in. Your password is never stored.
- A random device ID, so your server can tell this Fire TV apart from your
  other devices.

This stays on the Fire TV. Signing out deletes the stored sign-in and tells your
server to end the session; the server address is kept so you can sign in again.
Uninstalling the app deletes everything.

## What Jellyfire sends to your Jellyfin server

Only to the server you chose, the same information any Jellyfin app sends:

- Your user name and password when you sign in (or a Quick Connect code).
- The app's name and version, the device name ("Fire TV (Vega)") and the device
  ID, which your server shows in its dashboard.
- What you watch and how far you get, so the server can keep your resume points,
  watched status and Next Up. This is shared with your other Jellyfin apps and
  the server's administrator can see it, as with any Jellyfin app.

How your server stores and uses this is up to whoever runs it. If that isn't
you, ask them.

If your server address starts with `http://` rather than `https://`, this
traffic, including your password when you sign in, isn't encrypted on your
network. Use `https://` for a server that's reached over the internet.

## What the developer receives

Nothing. Jellyfire doesn't contact the developer or any third-party service.

Amazon may collect information about app use on Fire TV devices under its own
privacy notice. That is separate from Jellyfire and outside its control.

## Children

Jellyfire isn't directed at children and doesn't knowingly collect anything from
anyone. Parental controls are set on your Jellyfin server.

## Changes and contact

Changes to this policy are published at
<https://github.com/JohnByrneAus/jellyfire/blob/main/PRIVACY.md>, where the
history of every change is also visible.

Questions: open an issue at <https://github.com/JohnByrneAus/jellyfire/issues>.
