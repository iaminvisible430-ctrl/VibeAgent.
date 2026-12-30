# VibeAgent Firestore Security Specification

## Core Invariants
1. **Default Deny**: Every unmatched path is denied read and write access (`match /{document=**} { allow read, write: if false; }`).
2. **Owner-Only Isolation & PII Protection**:
   - `/users/{userId}` contains private Google email/profile fields and is strictly readable/writable only by `request.auth.uid == userId` (verified email required for writes).
   - `/vibeAccounts/{accountId}` and all subcollections (`messages`, `logs`, `contactRules`, `workflows`, `workflowEntries`, `notes`) are readable/listed/writable/deletable only by the owning Google user (`resource.data.ownerId == request.auth.uid`).
3. **Rule-Enforced Ownership & Subcollection Master Gate**:
   - All subcollection writes and reads verify `get(/databases/$(database)/documents/vibeAccounts/$(accountId)).data.ownerId == request.auth.uid` (and `ownerId` matches `request.auth.uid` on the document itself).
4. **Immutability & Server Timestamps**:
   - `userId`, `id`, `ownerId`, `accountId`, and `createdAt` are immutable after creation.
   - `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Bounded Data & Schema Validation**:
   - String lengths strictly bounded (names `<= 80`, note titles `<= 120`, instructions `<= 2000`, bodies `<= 2000`, workflow summaries `<= 1200`, phone `<= 32/40`).
   - Arrays bounded (`permittedAccounts <= 50`, `permittedGroups <= 50`, `groupHashtags <= 15`, `selectedChatJids <= 50`, `selectedChatNames <= 50`, `triggerTags <= 20`, `queryTags <= 15`) with element type checks.
   - Enum fields constrained (`managementMode`, `permittedAccountsMode`, `groupMessagesMode`, `whatsappStatus`, `direction`, `status`, `level`, `permission`, `plan`, `pattern`, `audience`, `replyMode`, `targetMode`, `triggerMode`, `source`).
6. **Field Whitelisting**:
   - Every `create` and `update` checks `keys().hasOnly(...)` / `diff(resource.data).affectedKeys().hasOnly(...)`.

## Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read of `/users/{uid}` -> DENY
2. User A reading/listing User B's `/vibeAccounts` without matching `ownerId` -> DENY
3. User A updating User B's `/vibeAccounts/{id}` -> DENY
4. User A spoofing `ownerId` on create inside `/vibeAccounts` -> DENY
5. Client changing `plan` from `'free'` to `'enterprise'` on `/users/{uid}` -> DENY
6. Client mutating `ownerId` or `createdAt` on `/vibeAccounts/{id}` -> DENY
7. Client injecting extra unexpected field `isAdmin: true` on any entity -> DENY
8. Client omitting `updatedAt == request.time` or forging past timestamp -> DENY
9. Client creating oversized array (`permittedAccounts.size() > 50`) -> DENY
10. Client writing message under another user's `/vibeAccounts/{otherId}/messages` -> DENY
11. Unverified Google email writing `/users/{uid}` or `/vibeAccounts/{id}` -> DENY
12. Querying `/test/connection` or unknown collection path -> DENY
