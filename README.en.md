# FLICK/STRIKE

[한국어](README.md) · **English**

**Track 1 finalist at OpenAI Game Builders Seoul 2026 · Team FLICKER**

FLICK/STRIKE is a browser-based 3D rhythm game. Move a neon ball to strike directional cubes on the beat, pass through rings, and dodge walls across four songs and four difficulty levels.

[Play in your browser](https://flick-slice-rhythm.every.chatgpt.site/) · [Watch the mobile gameplay demo](https://flick-slice-rhythm.every.chatgpt.site/flick-strike-demo.mp4) · [Official finalist announcement](https://openaigame2026.com/ko/news/shortlisted-teams)

## Gameplay preview

![FLICK/STRIKE gameplay showing cube impact effects, wall dodges, and ring runs](docs/gameplay.gif)

## How to play

1. Choose `노래 고르기` (Choose a song), pick a track and difficulty, then select `게임 시작` (Start game).
2. On a phone, tilt the device or swipe if motion controls are unavailable. On desktop, use the mouse or arrow keys.
3. Move the ball into the marked face of an approaching cube, steer through rings, and move through the openings in walls. Press Escape or tap briefly during play to pause.

The game interface is in Korean.

## Run locally

Use Node.js 22.13 or later.

```sh
npm ci
npm run dev
npm test
```

The test command runs the production build, type checks, and game regression tests.

## Credits

- **Suno** was used to create the four tracks: FLICK STRIKE, NEON COLLISION, MOONSTEP, and CHASING THE SIGNAL.
