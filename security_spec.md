# Security Specification & Payload-First TDD (Phase 0)

## 1. Data Invariants
1. **Master Admin Isolation**: Only the bootstrapped verified owner (`prinsrobbin@gmail.com`) or users listed in `/admins/{uid}` (`isAdmin()`) may access financial subcollections (`/trips/{tripId}/fines`, `/trips/{tripId}/invoices`), private driver phone numbers (`/driverContacts`), or delete trips/stops/comments/signatures/documents.
2. **Driver Scope Enforcement**: Drivers may only read/list `/trips` where `createdByUid == request.auth.uid`, `driverNameNorm == userDriverNorm()`, or `assignedDriverNorm == userDriverNorm()`. Subcollections (`/stops`, `/comments`, `/documents`, `/signatures`) enforce parent trip membership via `get()` on the parent `/trips/{tripId}` document (Master Gate).
3. **No Self-Privilege Escalation**: Users creating or updating `/users/{userId}` can only set `role == 'driver'` and `uid == request.auth.uid`; they cannot write to `/admins/{userId}`.
4. **Immutable Ownership & Timestamps**: `createdAt` and `createdByUid` / `authorUid` are immutable after creation and validated against `request.time` and `request.auth.uid`.
5. **Strict Schema & Bounds**: Every write validates exact required/allowed keys (`hasAll` + `hasOnly`), string `.size()` bounds, regex IDs (`^[a-zA-Z0-9_-]+$`), numeric ranges, and `affectedKeys().hasOnly(...)` on every update action.
6. **PII Isolation**: Driver phone numbers are isolated in `/driverContacts/{driverId}` and readable/writable only by `isAdmin()`.

## 2. Dirty Dozen Malicious Payloads (All Must Return PERMISSION_DENIED)
1. **Privilege Escalation on User Profile**: Authenticated driver writes `/users/{uid}` with `{ role: 'admin' }`.
2. **Shadow Field Injection on Trip Create**: Authenticated user creates `/trips/trip1` with `{ ..., isVerified: true }`.
3. **Unverified Email Spoofing**: User with `email: 'prinsrobbin@gmail.com'` and `email_verified: false` tries to read `/trips/{tripId}/invoices/main`.
4. **Cross-Driver Trip Snooping (List)**: Driver `"klaas van der wiel"` queries `/trips` without scoping to their own `driverNameNorm` or `createdByUid`.
5. **Driver Reading Financial Invoice**: Driver reads `/trips/{tripId}/invoices/main` even on their own assigned trip.
6. **Driver Creating Fine**: Driver creates `/trips/{tripId}/fines/fine1` on their own trip.
7. **Driver Reading Private Driver Phone**: Driver reads `/driverContacts/jeffrey_raatjes`.
8. **ID Poisoning**: User creates `/trips/` with a 200-char invalid ID containing slashes/spaces.
9. **Client Timestamp Forgery**: User creates `/trips/{tripId}/comments/c1` with `createdAt` in the past instead of `request.time`.
10. **Immutable Author Spoofing**: Driver updates `/trips/{tripId}` attempting to overwrite `createdByUid` to another user's UID.
11. **Oversized Payload (Denial of Wallet)**: User writes a 2MB `note` string into `/trips/{tripId}/stops/s1`.
12. **Subcollection Orphan Write**: Driver creates `/trips/nonexistent_trip/stops/s1` where parent trip does not exist.
