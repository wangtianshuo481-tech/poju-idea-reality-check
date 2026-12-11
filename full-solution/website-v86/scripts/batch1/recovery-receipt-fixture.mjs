// Positive UI recovery fixtures use real SHA-256 without worker-pool timing. Actual API/fault coverage lives in
// usage-recovery-test.mjs and uses WebCrypto plus the real operation journal and SQLite handler.
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
export const receiptCrypto={randomUUID,subtle:{async digest(algorithm,data){assert.equal(algorithm,'SHA-256');return new Uint8Array(createHash('sha256').update(data).digest()).buffer;}}};
