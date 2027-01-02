# TASKS
Mark [x] only after you have tested it and pushed to GitHub.

## Day 1: Base
- [ ] T1. Project skeleton, Worker + D1 binding, all tables, deploy. Test: live URL opens, tables exist. *(Code scaffolded; pending D1/R2 creation, migration, deploy, verification, and push.)*
- [ ] T2. Login and 3 roles, seed users (1 admin, 1 buyer, 2 vendors). Test: vendor cannot open /admin or call admin API. *(Code and env-based seed script ready; pending local/remote D1 seeding, live login & RBAC verification, and push.)*
## Day 2: Admin
- [x] T3. Users and products add/edit, image upload to R2. Test: new product with image appears.
## Day 3: Vendor
- [x] T4. Vendor products + admin approval. Test: unapproved product is hidden from buyer.
## Day 4: Buyer
- [x] T5. Catalogue, filter, product page. Test: works on your phone.
## Day 5: RFQ and order
- [x] T6. RFQ -> assign -> rate -> quote. Test: buyer API response has no vendor data.
- [x] T7. Accept, order, status. Test: one RFQ reaches DISPATCHED.
## Day 6: Data
- [ ] T8. CSV import and 30 sample products. Test: all show correctly. *(Orders creation on accept + /orders, /vendor/orders, /admin/orders + GET/PATCH /api/orders implemented and pending live D1 verification & push; 30 sample products data seed remains pending.)*
## Day 7: Demo check
- [ ] T9. Run PROMPTS.md #4 and fix issues. Rehearse the full flow.
## After web works
- [ ] T10. Telegram linking with invite token. Test: 3 accounts linked.
- [ ] T11. Telegram notifications and buttons. Test: full RFQ from Telegram.
- [ ] T12. Extend to 150 sample products.
