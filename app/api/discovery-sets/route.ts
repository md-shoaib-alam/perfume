import { NextResponse } from 'next/server';
import { noStoreHeaders } from '@/lib/httpCache';
import { adminGuard, sameOriginGuard } from '@/lib/roles';
import { databases, APPWRITE_DATABASE_ID, ID, hasServerKey } from '@/lib/appwriteServer';
import { DISCOVERY_SETS_TABLE_ID, fetchDiscoverySetRow } from '@/lib/discoverySets';
import { normalizeDiscoverySetDoc } from '@/lib/pricing';

const MAX_POOL_SIZE = 50;

function readConfig(body: any) {
  const name = String(body?.name ?? '').trim().slice(0, 255) || 'Discovery Set';
  const description = String(body?.description ?? '').trim().slice(0, 5000);
  const sampleSize = String(body?.sampleSize ?? '').trim().slice(0, 32) || '10ml';

  const price = Math.max(0, Math.round(Number(body?.price) || 0));
  const mrp = Math.max(0, Math.round(Number(body?.mrp) || 0));

  const minPicks = Math.min(MAX_POOL_SIZE, Math.max(1, Math.floor(Number(body?.minPicks) || 1)));
  const maxPicks = Math.min(MAX_POOL_SIZE, Math.max(minPicks, Math.floor(Number(body?.maxPicks) || minPicks)));

  const rawPool = Array.isArray(body?.poolProductIds) ? body.poolProductIds : [];
  const poolProductIds = Array.from(
    new Set(rawPool.map((id: any) => String(id).trim()).filter(Boolean))
  ).slice(0, MAX_POOL_SIZE);

  const image = String(body?.image ?? '').trim().slice(0, 2048);
  const isActive = Boolean(body?.isActive);

  return { name, description, price, mrp, minPicks, maxPicks, sampleSize, poolProductIds, image, isActive };
}

export async function GET() {
  try {
    const doc = await fetchDiscoverySetRow();
    return NextResponse.json(doc ? normalizeDiscoverySetDoc(doc) : null, { headers: noStoreHeaders });
  } catch (err: any) {
    const message = String(err?.message || '');
    console.error('API /api/discovery-sets GET error:', err);
    return NextResponse.json({ error: message || 'Failed to load discovery set' }, { status: 500 });
  }
}

/**
 * Single-config store: the first save creates the row, every later save updates it.
 */
export async function POST(req: Request) {
  const originError = sameOriginGuard(req);
  if (originError) return originError;

  const guard = await adminGuard();
  if (guard) return guard;

  // The table grants guests read only. Without a server key this write would be
  // refused by Appwrite for the confusing reason, so refuse it here instead.
  if (!hasServerKey) {
    return NextResponse.json(
      {
        error:
          'Server cannot write to Appwrite: APPWRITE_API_KEY is not configured. Add it to .env locally and to the Vercel project environment variables, then redeploy.'
      },
      { status: 503 }
    );
  }

  try {
    const config = readConfig(await req.json());
    const payload = {
      ...config,
      poolProductIds: JSON.stringify(config.poolProductIds)
    };

    const existing = await fetchDiscoverySetRow();
    const doc = existing
      ? await databases.updateDocument(APPWRITE_DATABASE_ID, DISCOVERY_SETS_TABLE_ID, existing.$id, payload)
      : await databases.createDocument(APPWRITE_DATABASE_ID, DISCOVERY_SETS_TABLE_ID, ID.unique(), payload);

    return NextResponse.json(normalizeDiscoverySetDoc(doc), { headers: noStoreHeaders });
  } catch (err: any) {
    const message = String(err?.message || '');
    // Never drop fields silently the way the collections route does: a missing
    // column must surface, or the admin sees a saved set that lost its picks.
    const error = /attribute|column|schema|invalid value/i.test(message)
      ? `The discovery_sets table schema does not match this save. Detail: ${message}`
      : message || 'Failed to save discovery set';
    console.error('API /api/discovery-sets POST error:', err);
    return NextResponse.json({ error }, { status: 500 });
  }
}
