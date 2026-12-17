# Para Khata Security Specification

## 1. Data Invariants
1. All shopkeeper data (`UserProfile`, `Customer`, `Delivery`, `TimelineEntry`, `RememberedItem`) is strictly owned by a single verified user (`request.auth.uid == userId` and `request.auth.token.email_verified == true`).
2. A `Delivery` document cannot be created unless the referenced `customerId` exists under `/users/{userId}/customers/{customerId}` and belongs to `userId`.
3. `TimelineEntry` and `RememberedItem` documents under `/users/{userId}/customers/{customerId}/...` cannot exist without a valid parent `Customer` belonging to `userId`, and `data.customerId == customerId`.
4. `ownerId`, `customerId` (on subcollections/deliveries), and `createdAt` are immutable once created.
5. `createdAt` and `updatedAt` must strictly equal `request.time` (server timestamps).
6. Once a `Delivery` reaches `status == "delivered"`, it cannot revert back to `"pending"` or be modified (Terminal State Locking).
7. Every string field has strict `.size()` bounds; every numeric balance/rate/amount has strict range bounds; all IDs match `^[a-zA-Z0-9_\\-]+$`.
8. No shadow/ghost fields are allowed (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Payloads (Expected `PERMISSION_DENIED`)
1. Unauthenticated read or write on `/users/{userId}/customers/{customerId}`.
2. Unverified email (`email_verified == false`) attempting to create a `Customer`.
3. Identity spoofing: User A writing a `Customer` under `/users/{userB}/customers/c1`.
4. Owner field spoofing: User A creating a `Customer` under `/users/{userA}/customers/c1` with `ownerId: userB`.
5. Shadow field injection: Creating a `Customer` with an extra field `isAdmin: true` or `verified: true`.
6. Client-forged timestamp: Creating a `Customer` with a backdated `createdAt` instead of `request.time`.
7. Oversized ID poisoning: Creating a document with `customerId` longer than 128 chars or containing `../` or `$`.
8. Oversized string DoW: Creating a `Customer` with a 5000-character `name` or `lane`.
9. Negative balance poisoning: Setting `balanceDue: -500` on a `Customer`.
10. Orphaned delivery: Creating a `Delivery` referencing a non-existent `customerId`.
11. Terminal state reversal: Updating a `Delivery` with `status: "delivered"` back to `status: "pending"`.
12. Cross-user list scraping: User A running a `list` query on `/users/{userB}/customers`.
