# Host the studio and game

Both pages run in the browser. Fieldwork processes the map locally. No image upload, Python service, database or Unity licence server is required. Visiting `/studio/` does not replace the game at `/play/`.

| URL | Publish this file |
| --- | --- |
| `/studio/` | `Fieldwork.html` as `studio/index.html` |
| `/play/` | `PineRidge.html` or a trusted standalone game export as `play/index.html` |
| `/unity/` | Optional Unity Web output directory with its own `index.html` |

For the two standalone pages, any static HTTPS host supporting directory indexes works. Upload just the contents of the public directory prepared below. Set a root redirect to `/studio/` on that host.

## GitHub Pages

In [Settings → Pages](https://github.com/laurioma/digiorienteering_ai/settings/pages), set **Build and deployment → Source** to **GitHub Actions**. Push the workflow to main, or select **Publish orienteering site → Run workflow** on main in [Actions](https://github.com/laurioma/digiorienteering_ai/actions) after enabling Pages.

The [workflow](../.github/workflows/pages.yml) runs the JavaScript and Python tests, builds the studio and regenerates the Pine Ridge game from the example in tools/build.py. It stages the landing page, a course thumbnail and the two standalone pages only. Private maps must also stay out of the public Git repository. The public homepage will be https://laurioma.github.io/digiorienteering_ai/ with relative links to play/ and studio/. Unity Web needs a separate editor build and is excluded here.

## Run on a Linux server

From the repository root with both standalone HTML files built, use Docker Compose v2.

```sh
install -d -m 755 deploy/public deploy/public/studio deploy/public/play
install -m 644 Fieldwork.html deploy/public/studio/index.html
install -m 644 PineRidge.html deploy/public/play/index.html
chmod 644 deploy/nginx.conf
docker compose -f deploy/compose.yaml up -d
curl -fI http://127.0.0.1:8080/studio/
curl -fI http://127.0.0.1:8080/play/
```

Only `deploy/public/` is served. Keep private maps, credentials and source files outside it. The container listens on host loopback. For public access point a DNS record at the server, allow ports 80 and 443, and use an HTTPS reverse proxy. For example, with Caddy on the same host, replace the domain in this Caddyfile block and reload Caddy.

```caddyfile
orienteer.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Open both URLs over HTTPS. Test a local map in the studio, then open the exported game separately. To stop the service run `docker compose -f deploy/compose.yaml down`.

## Publish your own course

Export a standalone game from Fieldwork. After confirming map rights and checking the course, replace the live page atomically. The directory is mounted read-only in Nginx, so host changes appear without restarting.

```sh
install -m 644 /path/to/your-game.html deploy/public/play/next.html
mv deploy/public/play/next.html deploy/public/play/index.html
```

Only publish HTML you trust. It executes on your site's origin and embeds the course and map. For future community sharing, accept validated data files with size limits and access controls, assign course IDs and load them through a fixed game client. Keep untrusted HTML off the studio's origin.

## Optional Unity Web build

Copy the exported `World.json` and `Map.png` into Unity's `Assets/Resources/` and rebuild Web. Copy the full clean build output into `deploy/public/unity/`, including `index.html`, `Build/` and template assets. Make directories traversable and files readable by the container user. Changing the standalone game does not update Unity.

This example targets single-threaded builds, including gzip or Brotli with Unity's Decompression Fallback disabled. Serve Brotli over HTTPS. Confirm that a real build asset returns `Content-Type: application/wasm` and the matching `Content-Encoding: br` or `gzip` when compressed. Check the proxy preserves those headers and does not compress an already compressed response. Threaded Unity builds also need cross-origin isolation.
