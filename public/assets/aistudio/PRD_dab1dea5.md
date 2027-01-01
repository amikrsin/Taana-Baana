# PRD: Taana Baana (Demo MVP)

## Goal
Show company seniors how buyers, vendors and admin can run sourcing through our own system instead of loose chats. Web first, Telegram second, WhatsApp later.

## Roles
- Buyer: browse catalogue, request quote, accept or reject, track order.
- Vendor: add products, answer RFQs sent to them, update order status.
- Admin: manage users, approve products, route RFQs, add margin, send quotes.
Accounts are created by admin only (invite based).

## Features
1. RFQ (Request for Quotation)
2. Buying process: quote accept -> order -> status tracking

## Screens
- Buyer: login, catalogue with category filter and search, product page, request quote form, my RFQs, my orders.
- Vendor (/vendor): my products, add/edit product, RFQ inbox, send rate, my orders.
- Admin (/admin): dashboard counts, users, product approval, CSV product upload, RFQ detail, orders.

## Data
15 categories: Women (Kurtis, Dresses, Tops, Co-ord Sets, Bottom Wear), Men (Shirts, T-shirts, Trousers, Denim), Kids (Boys, Girls, Infant Wear), Winter Wear, Nightwear, Home Furnishing.
Start with 30 sample products, later 150. All labelled "Sample Product". No real company data.

## Out of scope
Payments, cart, shipping, returns, credit limit, commission reports, ratio-pack ordering, WhatsApp.

## Demo is successful when
One RFQ goes from buyer to Dispatched on screen, with no vendor name or rate visible to the buyer.
