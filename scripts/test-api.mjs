/** `npm run test:api` — runs the API checks against the local database only. */
import { spawnSync } from 'node:child_process'

const result = spawnSync(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', 'tests/api-integration.spec.ts', 'tests/admin-storefront.spec.ts', '--project=chromium', '--workers=1', '--reporter=list'],
  { stdio: 'inherit', env: { ...process.env, INTEGRATION_DB: '1' } },
)
process.exit(result.status ?? 1)
