# Third-party notices

Frees Craft is a private fork/derivative intended for use with XMCL. This file
records the direct dependencies known at D0; a complete license inventory will
be generated before any public release.

## XMCL

- Project: https://github.com/Voxelum/x-minecraft-launcher
- Vendored at: `upstream/xmcl`
- Commit: `60df9b32e7197a94ac3c3ed3915da2e66bed8c05`
- License: MIT
- Copyright: Copyright (c) 2023 ci010 (cijhn@hotmail.com)
- The upstream `LICENSE` file is preserved at `upstream/xmcl/LICENSE`.

## node-datachannel

- Package: `node-datachannel@0.32.3`
- License: Mozilla Public License 2.0 (MPL-2.0)
- Usage: unmodified runtime dependency providing WebRTC data channels.
- MPL-2.0 is file-level copyleft; files modified from node-datachannel must be
  made available under MPL-2.0. Frees Craft does not modify them.

## XMCL Web API (reference only)

- Project: https://github.com/Voxelum/xmcl-web-api
- License: none declared (GitHub API reports `license: null`)
- Usage: protocol study only. No code is copied, no Worker is deployed, and no
  official XMCL signaling/TURN service is assumed available to this fork.

## Other dependencies

`upstream/xmcl` carries its own third-party dependencies and lockfile. Their
licenses are recorded by the upstream project and will be audited before a
release. Minecraft itself is not distributed by this repository.
