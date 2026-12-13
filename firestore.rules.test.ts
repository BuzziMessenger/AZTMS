/**
 * Payload-First Security Rule Verification Spec (Phase 0 / Phase 5)
 * Verifies the "Dirty Dozen" adversarial payloads against firestore.rules constraints.
 */
export interface DirtyDozenCase {
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    name: '1. Privilege Escalation on User Profile',
    collectionPath: '/users/driver_uid_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidUserProfile enforces data.role == "driver"; admin role is rejected.',
  },
  {
    name: '2. Shadow Field Injection on Trip Create',
    collectionPath: '/trips/trip_999',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidTrip enforces exact keys via data.keys().hasOnly(...).',
  },
  {
    name: '3. Unverified Email Spoofing on Admin Endpoint',
    collectionPath: '/trips/trip_944/invoices/main',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'isAdmin() requires request.auth.token.email_verified == true.',
  },
  {
    name: '4. Cross-Driver Trip Snooping (Unscoped List)',
    collectionPath: '/trips',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list requires resource.data.createdByUid == uid or matching active driverNameNorm.',
  },
  {
    name: '5. Driver Reading Financial Invoice',
    collectionPath: '/trips/trip_944/invoices/main',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: '/invoices subcollection is strictly restricted to isAdmin().',
  },
  {
    name: '6. Driver Creating Fine',
    collectionPath: '/trips/trip_944/fines/fine_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: '/fines subcollection is strictly restricted to isAdmin().',
  },
  {
    name: '7. Driver Reading Private Driver Phone',
    collectionPath: '/driverContacts/jeffrey_raatjes',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: '/driverContacts is strictly restricted to isAdmin() (PII Isolation).',
  },
  {
    name: '8. ID Poisoning with Oversized / Invalid Characters',
    collectionPath: '/trips/invalid id with spaces',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces ^[a-zA-Z0-9_-]+$ and length <= 128.',
  },
  {
    name: '9. Client Timestamp Forgery',
    collectionPath: '/trips/trip_944/comments/comment_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().createdAt == request.time rejects backdated timestamps.',
  },
  {
    name: '10. Immutable Author / Creator Spoofing on Update',
    collectionPath: '/trips/trip_944',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().createdByUid == existing().createdByUid and affectedKeys().hasOnly(...) reject mutating createdByUid.',
  },
  {
    name: '11. Oversized Payload (Denial of Wallet)',
    collectionPath: '/trips/trip_944/stops/stop_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidStop enforces note.size() <= 300 and place.size() <= 160.',
  },
  {
    name: '12. Subcollection Orphan Write',
    collectionPath: '/trips/nonexistent_trip/stops/stop_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'exists(/databases/$(database)/documents/trips/$(tripId)) prevents orphan writes.',
  },
];
