# talk

Tiny self-hosted voice and video rooms, so cousins can chat while playing Minecraft. One Node.js process, one Svelte page, no accounts, no database, no third parties.

- Voice on, camera off by default
- An admin creates rooms; each has its own join passwords, shared as invite links
- Up to 8 people per room
- Screen sharing from computers; join notifications; English and Latvian

## Try it locally

Needs Node.js 22 or newer.

```bash
npm install
```

```bash
npm run build
```

```bash
ADMIN_PASSWORD=local-admin-password npm start
```

Open <http://localhost:3000/admin>, log in, create a room and copy its invite link into two tabs. Use headphones, or the two tabs will echo.

To let other people in, follow the [deployment guide](docs/deployment.md).

## Develop

```bash
npm start
```

```bash
npm run dev
```

Run these in two terminals with `ADMIN_PASSWORD` set in `.env`, then open the address Vite prints. `npm test` runs the server tests.

## Documentation

This README is the root; everything else lives in [docs/](docs/).

| Document | Contents |
|---|---|
| [Product](docs/product.md) | Who it is for, scope and trust model |
| [Architecture](docs/architecture.md) | Design decisions, layout, configuration, limits |
| [Protocol](docs/protocol.md) | WebSocket signaling contract |
| [Interface](docs/ui.md) | Look, layout and copy rules |
| [Deployment](docs/deployment.md) | Docker or Node setup, nginx, TLS, firewall, troubleshooting |
| [Releases](docs/releases.md) | Release notes, versions and the published image |

Inspired by [MiroTalk SFU](https://github.com/miroslavpejic85/mirotalksfu), written from scratch and much smaller.

## License

[MIT](LICENSE)
