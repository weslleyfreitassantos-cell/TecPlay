# Show Stream Gateway

Streaming service owned by Show. It normalizes external live sources into one stable HLS contract for Show Player.

## Contract

Create/register a source through the private API and deliver only the returned playback URL to devices:

```text
POST /v1/sources
        ↓
https://stream.example.com/stream/t/<token>.m3u8
        ↓
Show Player / Media3
```

The gateway rewrites HLS master/media playlists so nested playlists, keys, init maps and media segments continue through Show instead of exposing upstream URLs to the player.

## Supported inputs

- YouTube URLs: resolved with `yt-dlp` and periodically renewed.
- Public HTTPS HLS manifests: validated and proxied directly.

Private/loopback/link-local upstream targets are rejected.

## Reliability behavior

- stable random source token;
- signed nested proxy URLs;
- persistent source registry;
- periodic YouTube refresh;
- immediate refresh after common expired-origin HTTP statuses;
- live-manifest stuck watchdog;
- safe redirect validation;
- Range forwarding for media resources;
- no-cache manifests and short segment cache;
- health and per-source diagnostics.

When a YouTube origin expires while a player is inside an old nested playlist, the proxy answers `410` after refreshing the source. Show Player should re-open the stable root token URL instead of attempting to keep using the old upstream URL.

## Required environment

```bash
SHOW_STREAM_ADMIN_TOKEN=<at least 32 chars>
SHOW_STREAM_SIGNING_SECRET=<at least 32 chars>
SHOW_STREAM_PUBLIC_BASE_URL=https://stream.example.com
```

Optional:

```bash
PORT=3010
SHOW_STREAM_DATA_FILE=/app/data/sources.json
YT_DLP_BIN=yt-dlp
YTDLP_COOKIES_FILE=/run/secrets/youtube-cookies.txt
SHOW_STREAM_UPSTREAM_TIMEOUT_MS=15000
SHOW_STREAM_YOUTUBE_REFRESH_MS=480000
SHOW_STREAM_STUCK_MANIFEST_MS=45000
```

Do not expose `SHOW_STREAM_ADMIN_TOKEN`, signing secret, cookies or yt-dlp state to the browser or Android app.

## API

### Register source

```http
POST /v1/sources
Authorization: Bearer <SHOW_STREAM_ADMIN_TOKEN>
Content-Type: application/json

{
  "name": "Jornal ao vivo",
  "inputUrl": "https://www.youtube.com/watch?v=..."
}
```

Response includes:

```json
{
  "source": {
    "playbackUrl": "https://stream.example.com/stream/t/<token>.m3u8"
  }
}
```

### Refresh source

```http
POST /v1/sources/<token>/refresh
Authorization: Bearer <SHOW_STREAM_ADMIN_TOKEN>
```

### Health

```http
GET /healthz
```

Detailed source health is available through authenticated `GET /v1/sources`.

## Container

```bash
docker build -t show-stream-gateway .
docker run --rm -p 3010:3010 \
  -e SHOW_STREAM_ADMIN_TOKEN=... \
  -e SHOW_STREAM_SIGNING_SECRET=... \
  -e SHOW_STREAM_PUBLIC_BASE_URL=https://stream.example.com \
  -v show-stream-data:/app/data \
  show-stream-gateway
```

In production put the container behind HTTPS/Nginx/Caddy and persist `/app/data`.
