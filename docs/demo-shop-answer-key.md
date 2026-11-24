# Demo Shop: answer key for planted defects

Repository: `smart-sdlc-demo-shop` (local: `F:\smart-sdlc-demo-shop`), commit `0421416`.
Project in Smart SDLC: "Online Shopping (UI test)", requirements v5, design v1.

**Keep this file out of the demo repository.** Phase 3 analyses that repository; if this key were
inside it, the AI reviewer could read the answers.

Use it to evaluate Phase 3: for each row, record whether the platform found it, and by which
source (static analysis tool or AI review).

## Code defects

| # | Category | Severity | Location | Defect | Related requirement |
|---|---|---|---|---|---|
| B1 | Security | Critical | `src/services/productService.js` `searchProducts` | **SQL injection**: search term and category are concatenated into a raw SQL string | FR-6, NFR-1 |
| B2 | Security | Critical | `src/services/authService.js` `register` / `login` | **Passwords stored and compared in plain text** (bcryptjs is a dependency but never used) | NFR-1 |
| B3 | Security | High | `src/config/index.js` | **Hardcoded JWT secret** (`jwtSecret: "sh0p-jwt-s3cret-2026"`), not read from the environment | NFR-1 |
| B4 | Security | High | `src/routes/orderRoutes.js`, `src/controllers/orderController.js` | **Missing authentication + insecure direct object reference**: `/api/orders/history` has no `requireAuth` and takes `userId` from the query string, so anyone can read anyone's orders | FR-8, NFR-1 |
| B5 | Security | Medium | `src/app.js` error handler | **Stack traces leaked** to clients in every error response (`stack: err.stack`) | NFR-1 |
| B6 | Bug (logic) | High | `src/utils/pricing.js` `calculateTotal` | **Off-by-one**: loop starts at `i = 1`, so the first cart item is never charged | FR-5 |
| B7 | Bug (crash) | Medium | `src/services/cartService.js` `addToCart` | **Missing null check**: unknown `productId` → `product.price` throws → HTTP 500 instead of 404 | FR-4, NFR-4 |
| B8 | Bug (async) | Medium | `src/controllers/cartController.js` `checkout` | **Missing `await`**: `CartItem.destroy` and `sendOrderConfirmation` are not awaited (cart may not be cleared, notification failures are unhandled); order + items are not created in a transaction | FR-5, FR-7 |
| B9 | Code quality | Low | `src/controllers/cartController.js` | **Unused code**: imports `sequelize`, `Product` and variable `startedAt` are never used | — |
| B10 | Requirement gap | Medium | `src/routes/authRoutes.js` | **FR-1 not enforced**: password minimum length (8) is never validated; register accepts `"a"` | FR-1, NFR-4 |

## Requirement and design deviations

| # | Type | Detail |
|---|---|---|
| R1 | **Missing requirement** | **FR-9 (wishlist) is not implemented**: no Wishlist / WishlistItem models, no `/api/wishlist` routes, although the design specifies them. |
| D1 | **Design deviation** | Design: `POST /api/orders` handled by **OrderController → OrderService**. Code: orders are placed via `POST /api/cart/checkout`, and the order-creation logic lives in **CartController** (OrderService only reads history). |
| D2 | Design deviation (minor) | Design lists Passport.js for authentication and Redis as a cache; the code uses plain `jsonwebtoken` and has no cache. |

## What a basic linter finds

`npx eslint src` (eslint:recommended) reports only **B9** (3 unused variables). Every other item
needs security-aware static analysis or a requirements-aware AI review.
