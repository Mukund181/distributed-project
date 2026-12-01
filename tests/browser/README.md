# Screen-sharing regression test

Requires Node.js, Google Chrome, and the local Loop Docker stack. The test captures only a generated browser tab using the real `getDisplayMedia` API. It checks decoded, advancing video frames in separate browser contexts, two viewers, reload, screen sharing without audio, and closing the captured tab.

From the project root, install the test dependencies and start a disposable local stack:

```powershell
npm --prefix tests/browser ci
docker compose --env-file .env.example -f docker-compose.yml -f tests/browser/compose.relay.yml -p loop up -d --build
```

Once the frontend is healthy, require TURN for both ends so a direct connection cannot hide a missing relay:

```powershell
$env:LOOP_TEST_RELAY='1'
$env:LOOP_TEST_TURN_TRANSPORT='tcp'
node tests/browser/screen-stream.mjs
$env:LOOP_TEST_TURN_TRANSPORT='udp'
node tests/browser/screen-stream.mjs
Remove-Item Env:LOOP_TEST_RELAY, Env:LOOP_TEST_TURN_TRANSPORT
```

The test checks that both selected ICE candidates are `relay`. Without `LOOP_TEST_RELAY`, normal direct-or-relayed negotiation is used. The fixture's loopback settings and fixed test secret are for this local test only; AWS uses the protected Ansible template, a separate secret, and the EC2 public address.

Temporary test accounts remain in the disposable local database until teardown. The test ends its broadcasts and closes its browser. Remove the test stack and database afterward:

```powershell
docker compose --env-file .env.example -f docker-compose.yml -f tests/browser/compose.relay.yml -p loop down --volumes --remove-orphans --rmi local
```

Service unit tests: `npm run build:services` followed by `npm run test:services`. Existing broader integration checks are in `work/creator-chat-check.mjs` and `work/browser/` (flows, refresh sessions, and upload errors). The upload test needs the app's configured Cloudinary credentials and deletes its temporary uploaded video.

Verified on 30 October 2026: nine service tests; TypeScript and lint checks; frontend and service Docker builds; native screen capture through TURN TCP and UDP; webcam, chat, Super Chat balances, authentication refresh/revocation, upload/playback, and mobile/error flows. Terraform validation, Ansible syntax, and offline startup with the rendered production relay configuration also passed. No AWS deployment or test from two physical remote networks was performed.
