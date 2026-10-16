# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Overview

Overleaf (Community Edition) is an open-source online real-time collaborative LaTeX editor. The codebase uses a microservices architecture with shared libraries, organized as an npm workspace monorepo.

> **Note:** Community Edition is intended for environments where all users are trusted. It lacks Sandboxed Compiles, meaning users have full access to container resources during LaTeX compiles.

## zip file uploads

When uploading zip files, the contents are extracted to `/var/lib/docker/volumes/develop_web-data/_data`. If you encounter permission issues with this directory, you can adjust the ownership and permissions using the following commands:

```shell
sudo chown -R 1000:1000 /var/lib/docker/volumes/develop_web-data/_data`
sudo chmod -R 755 /var/lib/docker/volumes/develop_web-data/_data
```

Run the above commands in the host terminal, then restart the services to apply the changes.

## Test

- Do not run static type checking, linting, or any test file

- Coding agents must not use browser control, browser automation, or browser-based visual debugging to validate UI changes. This prohibition applies to Google Chrome through the ChatGPT Chrome extension, the Codex in-app browser, Playwright, standalone browser binaries, Cypress, and equivalent browser-control surfaces.

- UI runtime, interaction, responsive-layout, and visual acceptance are performed by the developer. When a change requires UI verification, state the unverified scope and provide the developer with a concise manual verification checklist; do not treat browser verification as an agent completion requirement.

## UI Design System

- The project UI system must be based on shadcn/ui. Reuse and extend the existing shadcn primitives and semantic theme tokens instead of introducing a separate component foundation or visual language.

- Before planning or implementing any task that includes UI design, agents must load and follow the `vercel:shadcn` skill.

## Tips for docker commands

I have deployed the development environment in docker

- use `sudo docker`

## Architecture

### Microservices

The application is organized as services that communicate via HTTP and Redis pub/sub:

- **web** - Frontend API gateway and React application
- **document-updater** - Real-time document updates using operational transformation (OT)
- **clsi** - LaTeX compilation service
- **clsi-cache** - Caching layer for CLSI
- **real-time** - WebSocket-based real-time communication
- **docstore** - Document storage service
- **filestore** - File storage service
- **chat** - Chat functionality
- **contacts** - Contact management
- **notifications** - Notifications system
- **history-v1** - Document history and version control
- **project-history** - Project-level history
- **github-sync** - GitHub integration
- **analytics** - Analytics and metrics
- **templates** - Template management
- **references** - Reference management (BibTeX)
- **third-party-datastore** - External data storage
- **tpdsworker** - Background worker for third-party data
- **freegeoip** - Geolocation service
- **latexqc** - LaTeX quality check service
- **idp** - Identity Provider integration

### Shared Libraries

Libraries provide common functionality across services:

- **overleaf-editor-core** - Core editor functionality and OT operations
- **piece-table** - Piece table data structure for the editor
- **ranges-tracker** - Range tracking for collaborative editing
- **logger** - Logging utilities (bunyan-based)
- **metrics** - Metrics collection
- **settings** - Configuration management
- **mongo-utils** - MongoDB helpers
- **redis-wrapper** - Redis utilities
- **promise-utils** - Promise helpers
- **stream-utils** - Stream processing
- **object-persistor** - Object persistence layer
- **o-error** - Error handling utilities
- **validation-tools** - Validation utilities
- **fetch-utils** - HTTP fetch helpers
- **access-token-encryptor** - Token encryption

### Web Service Structure

The web service contains both backend and frontend code:

```
services/web/
├── app/                   # Backend code (Node.js/Express)
├── frontend/js/           # Frontend React code
├── modules/               # Feature modules
├── test/
│   ├── unit/              # Vitest unit tests
│   ├── frontend/          # Mocha frontend tests
│   └── acceptance/        # Acceptance tests
├── public/                # Static assets
├── webpack.config.*.js    # Webpack configuration
└── tsconfig.json          # TypeScript config for frontend
```

### Modules

Features are organized as modules within the web service:

```
services/web/modules/
├── account-recovery/
├── analytics/
├── branding/
├── chat/
├── code-mirror/
├── contacts/
├── document-history/
├── editor/
├── file-tree/
├── github-sync/
├── project-list/
├── settings/
├── subscription/
├── template-gallery/
├── writefull/
└── ...
```

Each module may contain:

- `app/` - Backend controllers/routes
- `frontend/js/` - React components
- `test/unit/` - Unit tests
- `test/frontend/` - Frontend tests
- `test/acceptance/` - Acceptance tests

## Testing

### Test Types

- **Unit tests** - Located in `test/unit/src/**/*.test.mjs` (Vitest) or `test/unit/` (Mocha)
- **Frontend tests** - React component tests in `test/frontend/` (Mocha + Testing Library)
- **Acceptance tests** - End-to-end tests in `test/acceptance/` (Mocha)
- **Cypress tests** - Component and E2E tests using Cypress

### Test File Conventions

- Vitest tests: `*.test.mjs`
- Sequential Vitest tests: `*.sequential.test.mjs` (runs before parallel tests)
- Mocha tests: `*.test.js` or `*.spec.coffee`

### Running Specific Tests

```bash
# Run a specific test file with Vitest
cd services/web && npx vitest run path/to/test.test.mjs

# Run tests matching a pattern with Mocha
MOCHA_GREP="pattern" npm run test:frontend

# Run a specific service's unit tests
cd services/document-updater && npm run test:unit
```

### Vitest Projects

Vitest is configured with two projects:

- **Parallel** - Most tests, runs in parallel (fileParallelism: true)
- **Sequential** - Tests marked `.sequential.test.mjs`, runs before parallel tests

## Tech Stack

### Backend

- Node.js (ES modules)
- Express
- Mongoose (MongoDB ORM)
- Redis (caching and pub/sub)
- Bull (job queues)
- Passport (authentication)

### Frontend

- React 18
- TypeScript
- CodeMirror 6 (editor)
- Webpack 5
- Tailwind CSS
- React Bootstrap
- Zustand (state management)
- i18next (internationalization)

### Development Tools

- Prettier (formatting)
- ESLint (linting)
- TypeScript (type checking)
- Vitest (unit testing)
- Mocha (legacy testing)
- Cypress (E2E testing)
- Storybook (component development)
- patch-package (dependency patching)

## Key Patterns

### Path Aliases

In `services/web/tsconfig.json`:

- `@/*` → `./frontend/js/*`
- `@modules/*` → `./modules/*`
- `@overleaf/*` → `../../libraries/*`
- `@ol-types/*` → `./types/*`

### Operational Transformation

The `overleaf-editor-core` library contains the core OT logic for real-time collaborative editing. The `document-updater` service manages OT operations and broadcasts updates via Redis.

### Real-time Updates

Services communicate via Redis pub/sub:

- `document-updater` publishes document updates
- `real-time` service handles WebSocket connections
- Clients receive updates via Socket.IO

### Logging

Use the `@overleaf/logger` library:

```javascript
const logger = require("@overleaf/logger");
logger.debug("message");
logger.info("message");
logger.error("error");
```

## Debugging

- use `./develop/bin/down` to stop the services
- use `./develop/bin/dev` to start the services in development mode

Services expose debugging ports (Chrome DevTools can attach):

- web: 9229
- clsi: 9230
- chat: 9231
- contacts: 9232
- docstore: 9233
- document-updater: 9234
- filestore: 9235
- notifications: 9236
- real-time: 9237
- history-v1: 9239
- project-history: 9240

## Environment Configuration

- `config/dev-environment.env` - Development environment variables
- `config/local-dev.env` - Local overrides
- `services/web/config/settings.webpack.js` - Webpack config
- `develop/docker-compose.yml` - Development Docker setup
- `develop/docker-compose.dev.yml` - Development overrides
