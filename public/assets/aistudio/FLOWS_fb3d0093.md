# FLOWS

## RFQ status
NEW -> SENT_TO_VENDOR -> VENDOR_QUOTED -> QUOTE_SENT -> ACCEPTED or REJECTED

## Steps
1. Buyer creates RFQ. Admin notified.
2. Admin assigns one or more vendors. They are notified without buyer identity.
3. Vendor sends rate and lead days. Admin notified.
4. Admin picks a vendor, sets buyer price (rate + margin), sends quote. Buyer notified.
5. Buyer accepts. Order created; admin and chosen vendor notified.

## Order status
CONFIRMED -> SAMPLING -> PRODUCTION -> QC -> DISPATCHED
Vendor or admin moves it one step at a time. Buyer is notified each time.

## Rate change
Vendor may change rate until the buyer accepts. Admin is alerted; buyer sees a new price only after admin sends a new quote.

## Telegram (one bot, private chats)
Admin shares t.me/<bot>?start=<invite_token>. On /start the Worker links telegram_id to the user; token works once.
Buttons: Buyer: New RFQ, My RFQs, Accept, Reject. Vendor: Open RFQs, Send Rate, Update Status. Admin: notifications with a link to the admin panel.
