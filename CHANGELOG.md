# Changelog

The changelog baseline is commit 4a57c3f. Project history prior to this commit is excluded.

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

