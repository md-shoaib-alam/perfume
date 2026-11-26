import { databases, APPWRITE_DATABASE_ID, Query } from '@/lib/appwriteServer';
import { normalizeDiscoverySetDoc, type NormalizedDiscoverySet } from '@/lib/pricing';

/**
 * Appwrite assigned this table ID automatically when it was created, so it is a
 * literal rather than a readable name like the other tables. Recreating the table
 * yields a new ID and this constant must follow it.
 */
export const DISCOVERY_SETS_TABLE_ID = '6b08a4200034181de7dd';

export async function fetchDiscoverySetRowById(id: string): Promise<any | null> {
  try {
    return await databases.getDocument(APPWRITE_DATABASE_ID, DISCOVERY_SETS_TABLE_ID, id);
  } catch (err: any) {
    console.warn(`[discovery-sets] Row ${id} not found:`, err?.message || err);
    return null;
  }
}

export async function fetchDiscoverySetRow(): Promise<any | null> {
  try {
    const res = await databases.listDocuments(APPWRITE_DATABASE_ID, DISCOVERY_SETS_TABLE_ID, [
      Query.limit(1)
    ]);
    return res.documents?.[0] ?? null;
  } catch (err: any) {
    const message = String(err?.message || '');
    // An absent or unreadable table is an unconfigured store, not a server fault.
    if (message.includes('could not be found') || message.includes('missing scopes') || message.includes('permission')) {
      console.warn('[discovery-sets] Table unavailable:', message);
      return null;
    }
    throw err;
  }
}

export async function fetchDiscoverySetConfig(): Promise<NormalizedDiscoverySet | null> {
  const doc = await fetchDiscoverySetRow();
  return doc ? normalizeDiscoverySetDoc(doc) : null;
}
