# Host Fieldwork

[GitHub Pages](https://laurioma.github.io/digiorienteering_ai/) serves the
self-contained studio at the project root. Legacy bookmarks under /studio/
and /play/ redirect there.

The [Pages workflow](../.github/workflows/pages.yml) runs the JavaScript and
Python tests on pushes to main, builds Fieldwork and publishes only the studio
and redirect pages. Use [Actions](https://github.com/laurioma/digiorienteering_ai/actions)
to review or rerun a deployment. Select GitHub Actions as the Pages source.

The default Nõmme sample is embedded. Other public map selections query
Overpass directly. The optional regional cache is local to the development
server and is excluded from static deployment. Keep private maps, credentials,
and course exports outside the public directory.

## Run on a Linux server

From the repository root after building the studio, use Docker Compose v2.

~~~sh
install -d -m 755 deploy/public
install -m 644 Fieldwork.html deploy/public/index.html
chmod 644 deploy/nginx.conf
docker compose -f deploy/compose.yaml up -d
curl -fI http://127.0.0.1:8080/
~~~

The container listens on loopback. Use an HTTPS reverse proxy for public
access. Stop the service with `docker compose -f deploy/compose.yaml down`.

## Optional Unity Web build

Copy the exported `World.json` and `Map.png` into Unity's `Assets/Resources/` and rebuild Web. Copy the full clean build output into `deploy/public/unity/`, including `index.html`, `Build/` and template assets. Make directories traversable and files readable by the container user. Changing the standalone game does not update Unity.

This example targets single-threaded builds, including gzip or Brotli with Unity's Decompression Fallback disabled. Serve Brotli over HTTPS. Confirm that a real build asset returns `Content-Type: application/wasm` and the matching `Content-Encoding: br` or `gzip` when compressed. Check the proxy preserves those headers and does not compress an already compressed response. Threaded Unity builds also need cross-origin isolation.
