# Jingle Words

A standalone, responsive classroom lobby for 35 Christmas word game stages. This folder is independent of the other projects in the workspace.

The clue deck uses the 15 supplied words and their matching pictures: angels, bells, candy cane, christmas, christmas tree, church, cookies, milk, elf, ornament, present, reindeer, santa claus, snowman, and star. Stage and round choose a fixed pair so students opening the same stage see the same clues.

The game is a head-to-head race: the first guest in a room is Guest 1 on the red left board; the second is Guest 2 on the green right board. Each guest can tap only their own keyboard. Room occupancy uses only the fixed `rooms/{stage}/guest1` and `rooms/{stage}/guest2` slots; an atomic transaction assigns the open slot and rejects a third guest. Shared guesses and scores are stored at `games/{stage}`. Both paths require a working Firebase config and deployed Realtime Database rules for live cross-device play.

## Run locally

Serve this folder from a local web server (Firebase Hosting, VS Code Live Server, or `npx serve .`). Opening `index.html` directly works for the demo lobby, but browser fullscreen, clipboard, QR generation, and Firebase require an HTTP(S) origin.

Without Firebase credentials, the lobby runs in demo mode. The host can still generate a QR code and a guest link that expires at its selected time. Immediate link revocation and shared room status require Firebase; in demo mode, ending a session only affects that host browser. For shared sessions across student devices, create a **dedicated Firebase project** and enable Firestore and Realtime Database. Put its web app values in `firebase-config.js`. The app uses Firestore `sessions/{id}` documents and Realtime Database `rooms/{stage}/{playerId}` presence records. Student seats are registered with Realtime Database `onDisconnect().remove()` so a closed connection releases the seat.

## Firebase rules

The rules below are a starting point for a public classroom guest lobby: clients can read sessions and stage presence, create/update session records, and manage their own room presence. For a school deployment, add Firebase App Check and tighten session creation to teacher authentication. A public web client cannot safely contain a teacher secret.

Firestore rules (`firestore.rules`):

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /sessions/{sessionId} {
      allow read: if true;
      allow create, update: if true;
      allow delete: if false;
    }
  }
}
```

Realtime Database rules (`database.rules.json`):

```json
{
  "rules": {
    "rooms": {
      "$stage": {
        ".read": true,
        ".write": true,
        "$seat": { ".validate": "$seat == 'guest1' || $seat == 'guest2'" }
      }
    },
    "games": {
      "$stage": { ".read": true, ".write": true }
    }
  }
}
```

The host dashboard includes session creation, a shareable link, QR code, automatic expiry, immediate end-session, and stage reset controls. Student links are checked against Firestore on entry and watched for early session termination. Browser fullscreen can only be requested in response to a student's stage tap, and the browser may decline it; use the fullscreen control if needed.

