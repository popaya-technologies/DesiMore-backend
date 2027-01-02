# Changelog

The changelog baseline is commit 4a57c3f. Project history prior to this commit is excluded.

## 2027-01-02

### Changed

- `GET /api/categories` returns only active categories with at least one active product.
  Empty categories are no longer listed. `productCount` no longer counts inactive products,
  and for signed-in wholesalers it counts only products with a wholesale price.
- `GET /api/categories` accepts `minPrice` and `maxPrice`. `productCount` and `meta.total`
  follow the price range, and categories with no product in it are left out. Wholesalers are
  filtered by wholesale price. Invalid prices return 400.

## 2027-01-01

### Added

- `node scripts/ups-rate-check.js` checks the UPS keys in `.env` by asking UPS for rates for one
  box. It only reads prices and creates no shipment or label.
- Orders save the shipping method the customer chose as `shippingCode` (`ups.03`) and
  `shippingMethod` (`UPS Ground`), returned with the order. Both are `null` for guest orders,
  orders with nothing to ship, and older orders. Run migration
  `AddOrderShippingMethod1793577600000` before starting this version.

### Changed

- Retail shipping uses live UPS negotiated rates for home delivery instead of mock rates.
  `UPS_ORIGIN_CITY`, `UPS_ORIGIN_STATE` (two letters) and `UPS_ORIGIN_ZIP` are required in
  `.env`. Only services UPS offers for the address are returned, so there can be fewer than
  four. Prices are kept for 15 minutes.
- Carts over 150 lb are priced as several equal boxes. `UPS_MAX_BOX_WEIGHT` in `.env` sets a
  lower limit.
- Shipping quotes and checkout return 503 when UPS cannot be reached, and 400 when UPS does
  not deliver to the address. Orders with a free shipping coupon do not need a UPS price.

### Fixed

- Checkout accepts only complete United States shipping addresses for carts that need
  shipping. Before, only the shipping quote checked this.

## 2026-12-31

### Fixed

- Creating or editing a parent category with a name that another one already has returns
  409 with `A parent category with this name already exists` instead of 500. Capitals and
  spaces at the start or end are ignored.
- Products whose image filenames contain spaces, for example
  `/catalog/Fish Curry Masala.jpg`, can be saved again. They returned 400 with
  `Invalid asset URL`. Spaces are accepted only in `/catalog/` and `/uploads/` paths, which
  also applies to download URLs.
- Deleting a coupon that was used, or a customer who has orders or an approval request,
  returns 409 with the reason instead of 500.
- Values too long or too large for the database return 400 instead of 500 for brands,
  categories, parent categories, system users, coupons, gift vouchers, carriers, FAQs, order
  statuses and languages. System user names and usernames can have up to 50 characters.
- A category and its SEO URL are saved together. When the SEO URL could not be saved, the
  API returned an error but kept the category. A keyword used by a page returns 409 with
  `This SEO keyword is already used by a page`.
- Deleting a category removes it and its SEO URL together, so a failed delete no longer breaks
  its link. A category used only by deleted products returns 409 with the reason instead of
  500.
- A carrier's URL can be cleared. An empty `carrierUrl` returned 400.
- A system user whose saved username has characters that are no longer allowed can be edited
  without changing the username.

### Changed

- `metaTitle` and `keyword` are optional when creating or editing a category. An empty
  `metaTitle` becomes the category name. An empty `keyword` keeps the saved one, or is made
  from the name (`Rice & Flour` becomes `rice-flour`, then `rice-flour-2` if it is taken).
  Fields left out of an edit are not changed.
- `wholesalePrice` accepts `null` on products, meaning the product is not sold wholesale.
- `keyword` is optional on brands. An empty one keeps the saved keyword, or is made from the
  name.
- Validation errors (400) in the admin modules include a `message` naming the first problem.
  Some returned only `errors`, or the message `Validation failed`.
- Coupon and gift voucher codes must be unique, ignoring capitals (409).

## 2026-12-30

### Changed

- Product returns only keep a record: staff add one for a delivered order and then change
  its status. Refunds, stock, gift vouchers and exchanges are handled by hand, and no email
  is sent. `PUT /api/product-returns/:id` accepts only `returnStatus`, which is also
  required when adding a return. See `docs/product-return-api.md`.
- `GET /api/product-returns` accepts `returnStatus`.

### Removed

- `POST /api/product-returns/:id/complete` and `/:id/reject`.

### Fixed

- A card charge confirmed after staff cancelled the order no longer brings the order back.
  The order stays cancelled, and its history says that the payment has to be refunded.
- `POST /api/payments/process` checks the card before creating an order: the number
  must have 13 to 16 digits (19 were allowed) and a correct check digit, and the card
  must not be expired. The 400 `message` names the problem, for example
  `Invalid card number`, instead of `Invalid payment data`.
- A payment request that Authorize.net refuses without creating a transaction is
  treated as a declined card: 400, no order placed, items back in the cart. It used to
  return 502 and leave an order with payment status `processing` that kept its stock
  and could not be cancelled. Orders already in that state are not changed.
- `POST /api/payments/process` answers 502 with the `orderId` when Authorize.net does not
  answer within 25 seconds, for example when the connection fails. It used to wait
  forever. The payment stays `processing`; an answer that arrives later is still
  recorded.
- The gateway's code and message are logged for every payment that is not approved,
  without card details.

## 2026-12-29

Run migration `AllowGuestOrders1793145600000` before creating guest orders.

Run migration `AddVoucherReturnAndRefundTracking1793232000000` before starting this
version: every order and payment query reads its columns.

Run migration `AddPendingRefund1793318400000` before starting this version: every
payment query reads its column.

Run migration `LinkReturnsToOrders1793404800000` before starting this version: every
product return query reads its columns.

Run migration `AllowFreeProductsAndThreeDecimalWeights1793491200000` before starting this
version: without it, products saved earlier with a `discountPrice` of 0 become free.

### Added

- Staff can create an order for a guest without an account with
  `POST /api/guest-orders` (needs `order:create`), for hand-over or delivery.
  Prices, tax, shipping and discount are entered by the admin; retail stock is
  checked and reduced. Payment is only recorded, never charged. See
  `docs/guest-order-api.md`.
- Guest orders have `userId: null` (`orders.userId` is now nullable).
  `GET /api/orders/admin` accepts `guest=true` or `guest=false`.
- Reviews submitted or edited by shoppers (`POST /api/reviews/product/:productId`,
  `PUT /api/reviews/mine/:id`) are rejected with 400 and a `message` when the title
  or text contains bad words in English, Hinglish or Hindi (new `obscenity`
  dependency). Existing reviews and reviews entered by admins are not checked.
- Wholesale requests have a `processing` status between `approved` and
  `delivered`. It is optional.
- `GET /api/wholesale-orders/:id` gives staff a `stock` list for a pending request:
  boxes needed, available and short per product and option.
- `PATCH /api/wholesale-orders/:id/status` accepts `incrementStock`. Approving
  without enough stock returns 409 `INSUFFICIENT_STOCK` with the shortages; with
  `incrementStock: true` the missing boxes are added and the request is approved.

### Changed

- Product returns are made for a delivered order and can hold several of its items, or
  all of them. `POST /api/product-returns` takes `orderId` (the order's ID) and `items`;
  customer and product details are copied from the order, and a quantity cannot be more
  than was bought. Older returns are kept. See `docs/product-return-api.md`.
- `PUT /api/orders/:id/status` only moves an order forward (pending, confirmed,
  processing, shipped, delivered; steps can be skipped) and returns 400 with the reason
  otherwise. Statuses added by an admin follow their sort order, always before
  delivered. An order with an account must be paid before it moves forward; guest
  orders need not be. It returns 409 when the order was changed in the meantime.
- Staff can cancel an unpaid order until it is shipped, including one in `processing`.
- `GET /api/orders/admin/:id` also returns `nextStatuses`, `isSentOut` and `payment`
  (amount, refunded amount and pending refund). `GET /api/wholesale-orders/:id` returns
  `nextStatuses` to staff.
- `search` on `GET /api/orders/admin` also matches the name, email and phone on
  the order's billing and shipping address, not only the order number.
- `search` and `customer` on `GET /api/cancelled-orders` also match the billing
  name and email, so cancelled guest orders can be found.
- HTML is stripped from the title and text of shopper reviews, and the text is
  limited to 2000 characters (400 above that).
- Wholesalers can place requests and fill their cart without any stock check.
  Wholesale stock is taken when a request is approved, no longer when it is
  placed, and returned when it is rejected. Pending requests that already took
  stock are not deducted again. No migration is needed.
- Rejecting a wholesale request requires `adminNotes` (400 without it).
- Only wholesalers can use `POST /api/wholesale-orders` (403 for others).
  Wholesalers get 403 from `POST /api/orders`, new checkouts on
  `POST /api/payments/process`, and applying coupons or gift vouchers. Their
  `POST /api/tax/quote` is always 0.
- Products without a wholesale price above 0 are hidden from wholesalers (404 on
  the product) and cannot be ordered by them.
- Wholesalers no longer get `quantity`, `wholesaleQuantity`, `stockStatus`,
  `stockStatusId` or option stock on products, and `inStock` is always true for
  products they can order. Their `inStock` and `stockStatusId` filters are ignored.
- Product list, search, related and message products include `discounts` (only the
  viewer's own group outside the admin panel).
- Cart `validationErrors` and checkout errors list every problem with the product's
  name, e.g. "Basmati Rice: Minimum quantity is 2".

### Fixed

- An order with a total of 0, for example fully covered by a gift voucher, is
  completed by `POST /api/payments/process` without charging the card. It used to
  fail after the voucher was spent. Staff can cancel such an order.
- A declined card on `POST /api/payments/process` no longer places an order. The items
  go back to the cart, and stock, gift voucher and coupon are released. The 400
  response has no `orderId`; try again with a new checkout. Staff see the attempt as a
  cancelled order with payment status `failed` and the reason in its history;
  `GET /api/orders` leaves it out for the customer.
- `POST /api/payments/refund/:paymentId` sends the card's last four digits, which the
  gateway requires. A partial refund adds to the new `refundedAmount` and keeps the
  order; a full refund returns the gift voucher amount and, unless the order was
  shipped or delivered, cancels it and returns the stock. Refunds above the remaining amount return 400
  with the reason instead of 500.
- A refund without a clear answer from the gateway returns 502 instead of saying it was
  not accepted, and no longer waits forever when the connection fails. Further refunds
  of that payment return 409 until staff report what Authorize.net shows with the new
  `POST /api/payments/refund/:paymentId/resolve` (`{ "sent": true | false }`). Two
  refunds at the same time send the money only once.
- Refunding the full amount of a charge that has not settled yet cancels (voids) it. A
  partial refund of such a charge returns 400 asking to try again later.
- A full refund of a shipped or delivered order keeps its order status instead of
  changing it to `cancelled`; only the payment status becomes `refunded`.
- Refunding a payment made while the Authorize.net account was in Test Mode
  (transaction ID `0`) returns 400 "This was a test payment, so there is nothing to
  refund" instead of the gateway's "The credit card number is invalid".
- Creating, editing and deleting product returns is limited to staff, like viewing them.
  Empty (`null`) values and invalid IDs no longer return 500, and `limit` is at most 100.
- Refunds are saved in the order history with the staff member's name, and the customer
  gets an email. The refund response has `notification`: `sent` or `failed`.
- Cancelling an order whose payment is `refunded` keeps that payment status.
- Setting an order's payment status to `refunded` returns its gift voucher amount.
- Cancelling an order no longer re-enables a gift voucher an admin had disabled.
- Coupons limited to categories work at checkout, not only in the cart.
- Product, wholesale and option value weights accept up to 3 decimals instead of 2.
- A `discountPrice` of 0 makes a product free; `null` means no discount. The migration
  changes existing zeros to `null`, so those products keep their regular price.
  Spreadsheet imports with 0 in `discountPrice` now make the product free: leave the
  cell empty for no discount.
- For wholesalers, price filters, price sorting and `maximumPrice` use the wholesale
  price instead of the retail price.
- One unavailable cart item no longer blocks adding or changing other items, for
  retail and wholesale. Checkout is still blocked until it is fixed or removed.
- Wholesalers can no longer list all wholesale requests, open other wholesalers'
  requests or change a status, even if their role has the permission.
- Sending `unitsPerCarton` or `boxQuantity` with a different
  `wholesaleOrderQuantity` no longer returns 400; the legacy field is ignored.

## 2026-12-28

Run migration `AddUserSessions1793059200000` before starting this version;
logins fail without it. Everyone has to log in again once.

### Added

- Each login has its own row in the new `user_sessions` table, so several
  devices, and the store and admin panel, can be signed in at the same time.
- Login is blocked for 15 minutes after 5 failed attempts on an account, counted
  across store and admin login (429). Counts are kept in memory (new
  `express-rate-limit` dependency).
- Shoppers can upload at most 20 images per hour with `POST /api/uploads/image`
  (429 after that). Rejected files do not count and staff are not limited.
- A password reset code stops working after 5 wrong guesses, and at most 5 codes
  per hour can be requested for an email (429).
- `POST /api/uploads/image` and `/api/uploads/images` accept AVIF images.

### Changed

- Product, category, parent category and FAQ read routes return inactive items
  only to the admin panel: `X-Client: admin` with a valid admin login and read
  permission. That header without a valid admin login now returns 401. Everyone
  else, including an admin browsing the store, gets active items only:
  - `GET /api/products` ignores `active` and `status`, except `status=delete`,
    which is still super admin only.
  - `GET /api/products/:id`, `/api/products/:id/related`, `/api/categories/:id`
    and `/api/faqs/:id` return 404 for an inactive item, and an inactive product
    cannot be added to a wishlist.
  - `GET /api/categories/names`, `/api/parent-categories/:id` and
    `/api/parent-categories/:id/categories` leave out inactive categories.
- `wholesale*` fields are returned only to wholesalers and the admin panel. They
  are left out of products, message products, wishlists, own reviews and carts,
  including the cart's wholesale totals and `wholesaleSummary`.
- Product `discounts` contain only the viewer's own customer group (guests: the
  default `Customer` group). The admin panel gets all of them.
- `GET /api/categories/:id` no longer includes `products`.
- Only an admin can hide or show a review. `isActive` is ignored on
  `POST /api/reviews/product/:productId` and `PUT /api/reviews/mine/:id`, and a
  hidden review stays hidden when its author edits it. This replaces the
  2026-12-24 behaviour.
- GIF uploads are no longer accepted, for admins or for customer product "file"
  options. They return 400 "Invalid file type. Only images are allowed." GIFs
  uploaded earlier are kept and still served.
- System users are disabled for now. `/api/system-users` and
  `/api/system-user-groups` return 404, system users get 401 "Invalid
  credentials" from `POST /api/auth/login`, and their existing sessions are
  rejected. Their login, routes and permission loading are commented out; their
  refresh code was removed with the old token handling. No tables or data changed.
- `POST /api/auth/register` and `/register/wholesaler` validate every field and
  return 400 with a readable `message`. Passwords need 8 to 100 characters, also
  on `POST /api/auth/reset-password`.
- `POST /api/auth/refresh-token` returns only a `message`; the tokens are set as
  HTTP-only cookies. Missing or invalid tokens return 401 instead of 400 or 500.
- Resetting a password, or an admin changing it, signs that user out everywhere.
- `npm run seed` creates the super admin from the `SEED_ADMIN_*` variables in
  `.env` and stops if one is missing. It no longer prints a password.
- `users.refreshToken` is no longer used. The column is kept for now.

### Fixed

- Parent category create and update accept only `name`, `description` and
  `image`. A sent `id` could overwrite another parent category.
- Sending `null` for a zone's `countryId`, or for the `languageId` of a store or
  SEO URL, returns 400 when updating.
- Logout always clears the cookies, ends only the current session, and takes
  effect immediately for access tokens too.
- `POST /api/auth/login` without a body returns 401 instead of 500.
- `POST /api/auth/reset-password` no longer reveals whether an email exists, and
  no longer reports success when the new password is missing.
- Assigning a role to a super admin no longer removes `su`, which locked the
  seeded admin out of the admin panel.

### Removed

- Product option values no longer have `points` and `pointsPrefix`. Requests that
  still send them are accepted and the fields are ignored, and product responses
  omit them even where they remain in stored data. New cart, order and wholesale
  option snapshots no longer include `pointsAdjustment`. No migration is needed.

## 2026-12-26

### Changed

- Product discounts are validated more strictly on create, update and import:
  `quantity` 1 to 99,999, `priority` 0 to 999 and `price` at least 0.01.
- A discount price must be lower than the price it replaces, otherwise the whole
  save is rejected with 400 "Discount price must be lower than the product
  price". The `Wholesaler` group is compared with `wholesalePrice` (per box) and
  every other group with `price`. A request that changes either price without
  sending `discounts` is checked against the stored discounts.
- Existing discounts that break these rules must be corrected before the product
  can be saved with its discounts.

## 2026-12-24

### Added

- Reviews record who wrote them in a new nullable `reviews.userId` column
  (migration `AddReviewUserId1792972800000`, linked to `users` with `ON DELETE
  SET NULL`). It is set on both shopper and admin creates and returned on every
  review response. Existing reviews keep `userId: null`.
- Shopper review management, for the signed-in user's own reviews only:
  `GET /api/reviews/mine` (paginated, includes inactive reviews),
  `PUT /api/reviews/mine/:id` (`title`, `text`, `rating`, `isActive`) and
  `DELETE /api/reviews/mine/:id`. Another user's review returns 404.
- `POST /api/reviews/product/:productId` accepts an optional `isActive`
  (default `true`); there is no approval step.

### Changed

- `POST /api/reviews/product/:productId` returns the saved review in `data`
  alongside `message`.
- `PUT /api/reviews/:id` (admin): content fields (`author`, `title`, `text`,
  `rating`, `dateAdded`) can be edited only on the admin's own reviews and on
  reviews with no `userId`. On anyone else's review only `isActive` may change;
  other fields return 403. `productId` can no longer be changed and is ignored.
- `POST /api/reviews` (admin) returns 404 "Product not found" for an unknown
  `productId` instead of a 500.
- Admin review create, update and delete (`POST /api/reviews`,
  `PUT /api/reviews/:id`, `DELETE /api/reviews/:id`) now require a staff
  account; shopper roles are rejected with 403 even if granted review
  permissions.

### Known issues

- Reviews created through `POST /api/reviews` by system users (staff accounts
  in `system_users`) fail with a 500, because `reviews.userId` references
  `users` only. Super admins (`su`) are not affected.

## 2026-12-23

### Added

- Separate admin login for super admins (`su`) only: `POST
  /api/admin/auth/login`, `/refresh-token` and `/logout`, using the
  `adminAccessToken` and `adminRefreshToken` cookies. Requests that send
  `X-Client: admin` are authenticated with those cookies; all others keep using
  the store cookies. `/api/auth/login` is unchanged.
- Login tokens carry a `scope` (`store` or `admin`) and are rejected on the other
  side. Existing tokens without a scope count as `store`.
- `PATCH /api/products/:id/restore` restores a soft-deleted product (super admin
  only). The product comes back inactive, with an SEO keyword generated from its
  title. Returns 404 for an unknown product, and 409 if the product is not
  deleted or a live product has the same title.
- `GET /api/products/deleted` lists soft-deleted products, most recently deleted
  first, with `search` (title, model, SKU), `page` and `limit` (super admin
  only).
- `GET /api/products` accepts `status`: `active`, `inactive` or `delete`
  (soft-deleted products, super admin only). It combines with the other filters,
  also applies to `meta.maximumPrice`, and takes precedence over `active=true`.
  An unknown `status` is rejected with 400.

### Changed

- Deleting a product now keeps its category, related-product, download and
  message links so a restore brings them back. Cart and wishlist entries and the
  SEO URL are still removed. Products deleted before this change have already
  lost those links.

## 2026-12-22

### Added

- `GET /api/products/categories/id/:id` supports `minPrice`, `maxPrice`,
  `page`, and `limit` query parameters and returns `maximumPrice` in `meta`,
  calculated from all active products in the category.

- `GET /api/categories` now returns all active categories, including empty
  categories, with a `productCount` field for each category.

- `GET /api/products` and `GET /api/products/categories/id/:id` accept
  `sort`: `featured` (default), `best_selling`, `title_asc`, `title_desc`,
  `price_asc`, `price_desc`, `date_desc`, `date_asc`. Sorting runs before
  pagination, so it applies across all pages. `best_selling` counts units sold,
  excluding cancelled and refunded orders. An unknown `sort` is rejected with
  400. Migration `AddOrderItemsProductIdIndex1792800000000` indexes
  `order_items.productId` for the best-selling sort.
- Product responses include `stockStatus: { id, name }` (the label from the stock
  status table) on all product GET routes, including the list, search, related
  and category routes.
- `GET /api/products` returns `meta.maximumPrice`, the highest product price
  across all products (only active ones with `active=true`), so the frontend
  can size its price filter. It ignores `minPrice` / `maxPrice` and is `null`
  when there are no products.

### Changed

- `GET /api/products/categories/id/:id` now defaults to the `featured` order
  (admin sort order, then newest) instead of newest first.
- A product's `inStock` is now derived from its `quantity` (`quantity > 0`)
  on every create and update. An `inStock` value sent by a client is ignored,
  so saving quantity 0 now marks the product out of stock. Use `isActive` to
  switch a product off. Existing products keep their stored flag until they are
  saved again.
- `GET /api/products` validates `minPrice` and `maxPrice`: a non-numeric or
  negative value, or `minPrice` greater than `maxPrice`, is rejected with 400
  instead of being ignored. Price filters compare the price as a decimal.
- **Breaking:** the legacy `outOfStockStatus` product field is removed. Send
  `stockStatusId` instead; sending `outOfStockStatus` is rejected with 400.
  `GET /api/products` filters by stock status only through `stockStatusId` (id
  or name); the `outOfStockStatus` and `status` query params are removed.
  Migration `DropProductOutOfStockStatus1792713600000` drops the
  `products.outOfStockStatus` column.

## 2026-12-21

### Added

- Users now belong to a customer group (`customerGroupId`). Registered
  customers and admin-created customers join the "Customer" group; wholesalers
  join the "Wholesaler" group. Missing groups are created on demand. Migration
  `AddUserCustomerGroup1792454400000` creates both groups and backfills existing
  users by role. User responses from `/api/auth` include `customerGroupId`.

### Changed

- New shopper accounts are stored with `userRole` `customer` instead of `user`
  (registration, admin-created customers, and admin edits). Wholesalers stay
  `wholesaler`. The admin form may still send `user_role: "user"`; it is saved
  as `customer`. Existing `user` rows are not converted.
- `GET /api/auth/users?role=user` and `?userRole=customer` both return accounts
  with either role.
- **Breaking:** product discounts reference a customer group by id. Send
  `discounts[].customerGroupId` (a customer group id) instead of
  `discounts[].customerGroup` (`"default"` / `"wholesaler"`); an unknown id is
  rejected with 400. `GET /api/products/form-options` returns `customerGroups`
  as `{ id, name }` rows from the customer groups table instead of a fixed
  list. Migration `LinkCustomerGroupsToDiscountsAndStores1792540800000` maps
  existing discounts: `default` to "Customer", `wholesaler` to "Wholesaler".
- Discount prices follow the shopper's customer group instead of their role.
  Accounts without a group use the "Customer" group, or "Wholesaler" for
  wholesalers. The role still decides whether wholesale prices, stock and
  minimums apply.
- **Breaking:** stores reference customer groups by id. Send `customerGroupId`
  (the group new customers join, default "Customer") and `customerGroupIds`
  (the groups offered) instead of the `customerGroup` / `customerGroups` names.
  Store responses return `customerGroupId`, `customerGroup`, `customerGroups`
  (group rows) and `customerGroupIds`. The default group is always offered.
  `GET /api/stores/form-options` also returns `customerGroups`. The same
  migration maps existing store group names (`Default` to "Customer"); names
  that match no group are dropped.
- A product's `outOfStockStatus` may be any stock status from the stock status
  table, given by id, name or key (`"in_stock"` matches "In Stock"), instead of
  four fixed values; prefer `stockStatusId`. It is kept as the key of the
  product's stock status. `GET /api/products` filters by stock status through
  `stockStatusId`, `outOfStockStatus` or `status` (id, name or key). Migration
  `SyncProductStockStatusKeys1792627200000` recomputes the key for existing
  products.
- A customer group used by a product discount or as a store's default group
  cannot be deleted (409).

### Removed

- The customer approval routes (`/api/customer-approvals`) are unmounted for
  now. The code is kept; uncomment the two lines in `src/app.ts` to restore it.

## 2026-12-19

### Added

- Added an optional `role` filter to `GET /api/auth/users`.
- Added product soft delete. Deleted products keep their data and gain a
  `deletedAt` timestamp (migration `AddProductSoftDelete1792368000000`).

### Changed

- `POST /api/auth/register/wholesaler` is now staff-only. It requires
  authentication, a staff account, and `user:create` permission; shoppers and
  unauthenticated callers receive 401 or 403.
- `GET /api/categories/all` returns every matching category when `limit` is
  omitted. Pagination applies only when `limit` is provided.
- `GET /api/auth/users` now lists all customer accounts regardless of role
  instead of only accounts with the `user` role.
- Usernames may contain only letters, numbers, and underscores. This applies to
  registration, wholesaler registration, profile updates, admin-created
  customers, and system users. Usernames and emails are stored trimmed and
  lowercased at registration.
- Login treats an identifier containing `@` as an email and anything else as a
  username, so one account's username cannot match another account's email.
- Deleting a product now soft-deletes it. Its cart, wishlist, related-product,
  category, download, and message links are removed; order items are kept so
  existing orders stay intact.

### Fixed

- Migration `AddSeoUrlUniqueness1792281600000` skips SEO URL unique constraints
  that already exist, so it can run on databases where they were added
  manually.

## 2026-12-16

### Added

- Added `date`, `startDate`, and `endDate` filters to `GET /api/coupons`;
  filters match coupons whose validity period overlaps the requested date or
  date range.

### Changed

- Order and wholesale-order status filters now accept a single status or a
  comma-separated list of statuses across relevant list endpoints.
- The user list endpoint now returns customer accounts only instead of
  accepting a role filter.

## 2026-12-11

### Added

<!-- - Added `GET /api/products/categories?category=<uuid1>,<uuid2>&page=1&limit=10`. -->
  The `category` parameter accepts one or comma-separated category UUIDs and
  returns paginated active products belonging to any requested category,
  without duplicates. Existing single-category routes are unchanged.
- Added `search`, `date`, `startDate`, and `endDate` filters to
  `GET /api/cancelled-orders`; search covers order number and customer name or
  email.
- Added date and date-range filters to `GET /api/product-returns`; search also
  matches the return ID.
- Added `status=active|inactive` and `date` or `startDate`/`endDate` filters to
  `GET /api/reviews`.

### Changed

- Customer-approval `search` now matches customer name, email, and customer
  group while retaining the specific `email` and `customerGroup` filters.
- Authentication can refresh tokens from a valid refresh-token cookie when the
  access-token cookie is missing, validating the account and stored customer
  refresh token.

## 2026-12-09

### Added

- Added required `search` query support to `GET /api/categories/search` and
  `GET /api/recipe-categories/search`; both endpoints return paginated results.
- Added message update and delete endpoints by key:
  `PUT /api/messages/:key` and `DELETE /api/messages/:key`.
- Added search and pagination to list endpoints for users, brands, categories,
  downloads, messages, admin orders, parent categories, products, recipe
  categories, reviews, and wholesale order requests.
- Added product-list filtering by title and stock status.
- Expanded review search to include product title, review date, and active or
  inactive status terms.
- Added product price filtering by `minPrice` and `maxPrice` to the local,
  uncommitted changes for `GET /api/products/categories/id/:id`.

### Changed

- Paginated list responses now include result data and pagination metadata on
  the affected endpoints.
- Product `inStock` is recalculated from quantity when saving a product and
  when inventory is reserved or released, unless an explicit stock value is
  supplied during save.
- Changed the default server port from `3000` to `8000`.
- Updated package-lock metadata; no dependency versions changed.

