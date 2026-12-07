# WeHaul mobile (Expo Go)

A small Expo app that opens the live WeHaul web app (https://wehaul-omega.vercel.app)
inside a native shell, so it can run on a phone through Expo Go. The web app in
`client/` is not changed.

What the shell adds:
- Phone back button / back swipe moves back inside WeHaul (closes sheets, returns Home)
- Location permission for drivers sharing their position
- Real haptics when the web app vibrates
- Call, text, maps and outside links open in the phone's own apps
- Offline screen with "Try again"

Not available in Expo Go: Google sign-in (Google blocks it inside apps; use email)
and push notifications while the app is closed. In-app live updates still work.

## Run it

1. Install **Expo Go** from the App Store or Google Play.
2. On the computer:
   ```bash
   cd mobile
   npm install
   npx expo start
   ```
3. Phone on the same Wi-Fi: scan the QR code (iPhone: Camera app; Android: Expo Go).
   Different networks: `npx expo start --tunnel`.

To point the app at another server, change `extra.appUrl` in `app.json`.
