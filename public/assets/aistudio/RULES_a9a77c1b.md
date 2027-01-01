# RULES (highest priority)
1. Every API route checks session and role in the Worker. Hiding a button is not security.
2. Buyer never receives vendor id, name, contact or vendor_rate in any API response or message.
3. Vendor never receives buyer identity, buyer_price, margin or another vendor's rate.
4. Users only read their own records.
5. No secrets or passwords in frontend code or GitHub.
6. Telegram webhook verifies the secret token header; users are identified only by telegram_id from that update.
7. Use parameterised D1 queries.
8. Only approved products appear to buyers.
9. Use sample data only.
