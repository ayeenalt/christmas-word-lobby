# Jingle Words

A standalone classroom lobby for 35 Christmas word game stages. The clue deck uses the 15 supplied Christmas words and images. Every stage and round maps to a fixed pair of clues.

## Multiplayer behavior

Guest 1 controls the red left board; Guest 2 controls the green right board. Guests race on their own keyboards. An atomic transaction reserves `rooms/{stage}/guest1` or `rooms/{stage}/guest2`; a third guest is rejected. Realtime Database `onDisconnect()` releases a seat after a tab closes. Scores and answers sync under `games/{stage}`. Expiring sessions, link revocation, and QR links are stored under `games/sessions/{id}` in the same Realtime Database.

## Firebase setup

The app uses only Firebase Realtime Database. Add the Firebase web app config to `firebase-config.js`, create the database, then publish the contents of `database.rules.json` in its Rules tab. The rules allow the public guest app to read rooms and sessions, write game state, and use only the two fixed room slots per stage.

Serve this folder over HTTP(S) for fullscreen, QR generation, clipboard, and Firebase support. Without Firebase, room buttons stay disabled so separate devices are not mistaken for connected guests.
