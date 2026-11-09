import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export const dynamic = 'force-dynamic';
export function GET() {
  let revision: string | null = null;
  try {
    const data = JSON.parse(readFileSync(join(process.cwd(), '.next/kalend-release.json'), 'utf8'));
    if (typeof data.revision === 'string' && /^[a-f0-9]{40}$/.test(data.revision)) revision = data.revision;
  } catch { /* Local builds have no release attestation. */ }
  return Response.json({ status: 'ok', revision, unitScopeVersion: 1 }, { headers: { 'Cache-Control': 'no-store' } });
}
