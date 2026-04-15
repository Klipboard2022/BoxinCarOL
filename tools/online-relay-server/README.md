# BoxinCar Online Relay Server

A minimal HTTP relay used by the `OnlineRelay` runtime.

## Quick Deploy (Render, easiest)

1. Push this repo to GitHub.
2. Open Render -> New -> Blueprint.
3. Select this repo and deploy using `render.yaml`.
4. Wait for service to become healthy.
5. Open `https://<your-service>.onrender.com/v1/multiplayer/health` and ensure `ok: true`.

Then set Unity `onlineRelayBaseUrl` to:

- `https://<your-service>.onrender.com/v1/multiplayer`

For WebGL, keep HTTPS and configure `CORS_ORIGINS` if you want to lock origins.

## Start

```bash
cd tools/online-relay-server
npm install
npm start
```

Optional env file:

```bash
cp .env.example .env
```

Default endpoint is:

- `http://127.0.0.1:8080/v1/multiplayer`

This matches the Unity default in `HomeMenuUI.onlineRelayBaseUrl` and `MultiplayerSessionManager.OnlineRelayBaseUrl`.

## Endpoints

- `POST /v1/multiplayer/host`
- `POST /v1/multiplayer/join`
- `POST /v1/multiplayer/push`
- `POST /v1/multiplayer/poll`
- `GET /v1/multiplayer/health`

## Environment Variables

- `PORT` (default `8080`)
- `CORS_ORIGINS` (default `*`, comma-separated when restricted)
- `ROOM_IDLE_TTL_MS` (default `1800000`)
- `MAX_MESSAGES_PER_ROOM` (default `8000`)

## Deploy for WebGL

For browser clients, deploy behind HTTPS and set proper CORS. Example:

- `https://your-domain.com/v1/multiplayer`

Then set `HomeMenuUI.onlineRelayBaseUrl` to that URL.

## Notes

- In-memory rooms only (process restart clears rooms).
- Intended for prototyping and small rooms.
- Keep max 2 players per room on game side.

## Two-device test checklist

1. Device A and Device B use mode `在线联机 / Online Multiplayer`.
2. Both use the same `onlineRelayBaseUrl`.
3. Device A hosts room code (for example `AB12CD`).
4. Device B joins the same room code.
5. Verify both clients show connected peer code.
