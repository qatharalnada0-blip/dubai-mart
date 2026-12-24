# Security Specification — Dubai Mart Sweets & Bakers POS

## 1. Data Invariants
1. **Role Integrity**: Only the bootstrapped owner (`qatharalnada0@gmail.com` with verified email) or an existing active `ADMIN` user in `/users/{uid}` may assign or alter user roles, manage settings, view/edit expenses, suppliers, purchases, raw materials, recipes, production batches, or approve returns.
2. **Self-Registration Guard**: A newly signed-in user registering their own `/users/{uid}` document cannot set `role: "ADMIN"` unless they are the verified bootstrapped owner email. All other self-registrations are strictly constrained to `role: "CASHIER"` and `active: true` (or updated only by an Admin).
3. **Cashier Scope Isolation**: Cashiers can only list/get their own `sales` (`cashierId == request.auth.uid`) and `saleItems` (`cashierId == request.auth.uid`). Cashiers have zero read/write access to `expenses`, `suppliers`, `purchases`, `purchasePayments`, `rawMaterials`, `recipes`, `productionBatches`, or `auditLogs` reads.
4. **Closed Register Immutability**: Once a `cashRegisters/{registerId}` document reaches `status == "CLOSED"`, no cashier can update or reopen it. `dailyClosings` are write-once immutable financial reports (only Admin can create, never update/delete).
5. **Financial & Audit Immutability**: `sales`, `saleItems`, `saleReturns`, `stockMovements`, `cashMovements`, and `auditLogs` cannot be deleted by clients; updates on `sales` and `saleItems` are restricted to return/refund status transitions by Admins.
6. **Path & Payload Hardening**: Every document ID matches `^[a-zA-Z0-9_\\-]+$` (max 128 chars). Every string field enforces `.size() <= MAX`. Every array enforces `.size() <= MAX`. All timestamps use `request.time`.

## 2. Dirty Dozen Adversarial Payloads
1. **Privilege Escalation on Signup**: Cashier sends `PUT /users/{uid}` with `{ role: "ADMIN" }` -> `PERMISSION_DENIED`.
2. **Unverified Email Admin Spoof**: User with unverified email token matching owner email attempts Admin read/write -> `PERMISSION_DENIED`.
3. **Cashier Reading Expenses**: Cashier sends `GET /expenses` -> `PERMISSION_DENIED`.
4. **Cashier Reading Other Cashier's Sales**: Cashier A lists `sales` without `where('cashierId', '==', uid)` -> `PERMISSION_DENIED`.
5. **Cashier Reading Suppliers/Purchases**: Cashier queries `/suppliers` or `/purchases` -> `PERMISSION_DENIED`.
6. **Cashier Modifying Closed Register**: Cashier sends `UPDATE /cashRegisters/{id}` when `existing().status == "CLOSED"` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection on Sale**: Cashier sends `CREATE /sales/{id}` with extra ghost field `{ isAudited: true }` -> `PERMISSION_DENIED` via `hasOnly`.
8. **ID Poisoning**: Client sends `CREATE /products/{1500_char_id}` -> `PERMISSION_DENIED` via `isValidId`.
9. **Cashier Deleting Sale History**: Cashier sends `DELETE /sales/{id}` -> `PERMISSION_DENIED`.
10. **Cashier Modifying Settings**: Cashier sends `UPDATE /settings/financial` -> `PERMISSION_DENIED`.
11. **Unbounded Array Payload**: Client sends `CREATE /recipes/{id}` with `ingredients` length 100 -> `PERMISSION_DENIED` via `ingredients.size() <= 40`.
12. **Client Timestamp Forgery**: Client sends `CREATE /sales/{id}` with backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
