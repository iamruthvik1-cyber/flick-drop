# FlickDrop

Free, open-source cross-device file flicking and media handoff between **Android** and **macOS** over local Wi-Fi.

## Features
- **Press, Hold & Flick Gesture (Android):** Hold a photo, video, file, or playing video and flick it off the top, left, or right edge of your phone screen with spring momentum and glowing edge feedback.
- **Slide-In Edge Overlay (macOS):** Files and videos slide onto your Mac screen from the matching edge. Videos handed off from your phone resume at the exact timestamp.
- **Local Wi-Fi Only:** No accounts, no cloud, no paywalls.

## Build on GitHub (`.apk` & `.dmg`)
1. Push this folder to a GitHub repository.
2. Open the **Actions** tab and run **Build FlickDrop (Android APK & macOS DMG)** (or push a tag like `v1.0.0` to create a Release).
3. Download **FlickDrop-Android-apk** (`.apk`) and **FlickDrop-macOS-dmg** (`.dmg`).

## Run Locally on macOS
```bash
cd desktop
npm install
npm start
```
To build the `.dmg` locally:
```bash
cd desktop
npm run dist:mac
```
