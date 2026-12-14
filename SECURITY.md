# Security policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | ✅        |

## What HoloHand does with your camera

- Camera frames go from `getUserMedia` straight into MediaPipe running in WebAssembly / WebGL **inside the page**.
- No frame, landmark or event is sent over the network. The library contains no analytics, telemetry or remote logging.
- The only network requests are downloads of the MediaPipe runtime and the hand model (from jsDelivr and Google's model bucket by default, or from your own server with `assetsBase`).

If you find any code path that sends camera data, landmarks or user data off the device, treat it as a security bug.

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's "Report a vulnerability" button (Security → Advisories) on this repository. You'll get an acknowledgement within 72 hours and a fix or mitigation plan within 14 days for confirmed issues.

Useful details: affected version, browser, a minimal reproduction, and impact.

## Hardening tips for site owners

- Self-host the assets (`assetsBase`) and pin versions so a third-party CDN can't change what runs on your page.
- If you use a Content Security Policy, allow `script-src` for the HoloHand script, `wasm-unsafe-eval` for MediaPipe's WebAssembly, and `connect-src` for the asset host.
