# Changelog

The changelog baseline is commit 4a57c3f. Project history prior to this commit is excluded.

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

### Working tree changes

- The price-range filter entry above is currently uncommitted in
  `src/controllers/product.controller.ts`; it is not part of commit `84a9ba1`.
