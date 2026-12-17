# Developer console: Christmas / New Year theme card
* Website theme now offers a third choice, **Christmas / New Year**, with its own swatch, "Preview Christmas" / "Preview New Year" buttons, and the Snowfall setting applies to Winter and Christmas.
* Theme swatches now stretch to the full card width.

# v4 – Winter theme (Dec 2026)
* **Two website themes: Normal (unchanged) and Winter.** The developer switches between them in **Admin → Developer console → Website theme** (developer role only). The change reaches visitors within about a minute; no redeploy.
* Winter look ("Frostline"): falling snow (two depth layers, drifts away from the pointer), icy palette, frosted navbar with snow on its roof, snow-capped buttons and cards, snowflake dividers, aurora hero with a snow drift at its feet, a deep snow bank in the footer, snowy splash screen and chatbot bubble.
* Snowfall amount is also a developer setting: Light / Normal / Heavy / Off (Off keeps the snowy look but no falling flakes). Visitors get a small ❄ button (bottom-left) to pause the snow; it respects "reduce motion" and pauses in background tabs.
* Preview without changing the live site: add `?theme=winter` or `?theme=normal` to any page URL (remembered for that browser session; `?theme=auto` clears it).
* Backend: `GET/PUT /api/developer/theme` (developer-only, audited), `theme` + `theme_snow` added to `GET /api/public/site-config`. Stored in the existing `site_settings` table (keys `site_theme`, `site_theme_snow`) - **no migration needed**. Fails safe to Normal.
* Website files: `js/theme-boot.js` (loaded in every page head), `css/winter.css`, `js/winter.js` (downloaded only in winter). `css/style.css` colours moved to variables (identical look in Normal).
* Deploy backend + admin + website together. Then Developer console -> Website theme -> Winter -> Apply.

# v3 – Messaging chain, WhatsApp inbox, maintenance forwarding (Nov 2026)
* **WhatsApp → SMS → Email** for every OTP, bill, fine, reminder, notice and reply. Provider is now **Bigtos** (replaces Twilio). Bigtos has no delivery receipts, so fallback happens on API-level failures only. See `docs/BIGTOS_SETUP.md`.
* Payment reminders, weekly (Monday) document reminders, maintenance-completion reminders and stay-expiry notices now use the same chain.
* Bug fixes: webhook attached inbound WhatsApp messages to the wrong conversation; delivery-status callbacks crashed; admin OTPs were logged as *tenant* conversations; strangers who wrote to us collided on one conversation; OTPs were stored in message metadata; numbers without a country code ignored the user's own code.
* New: `POST /api/maintenance/admin/:id/forward` (+ `/forwards`, `/forward-recipients`), attachment proxy for inbound media, conversation filters/search/unread and 24-hour-window info.
* Admin: new responsive Conversations UI, forward-to-phone modal in Maintenance, collapsed-sidebar logo fix, bigger logo on OTP/forgot-password pages, channel-neutral OTP wording.
* Action: set `BIGTOS_API_KEY` and `BIGTOS_WEBHOOK_SECRET` in `.env`, set the incoming-message webhook, create the WhatsApp templates (names in `BIGTOS_*_TEMPLATE`).

# Livinkey – security & app overhaul (what changed and what you must do)

## Do these first (cannot be done from code)
1. **Rotate every secret** you previously shared (DB password, JWT_SECRET, Gmail app password, Cloudinary, Bigtos, Razorpay, Firebase service account). Make JWT_SECRET a random 48+ character string. Keep `backend/.env` OUT of git and out of zip files you share. The app folder also contained a *server* Firebase service-account JSON – it has been removed; revoke that key.
2. **Set real values** in `backend/.env`: `MERCHANT_UPI_ID` (currently the placeholder `your_merchant@upi`), `BIGTOS_API_KEY`, and (if using Razorpay) `RAZORPAY_WEBHOOK_SECRET`.
3. **Gateway webhooks** – point them to the new verified endpoints:
   - Razorpay → `https://api.livinkey.com/api/payments/webhook/razorpay` (events: payment.captured, order.paid, payment.failed; use the webhook secret above)
   - Cashfree → `https://api.livinkey.com/api/payments/webhook/cashfree`
   - Bigtos → `https://api.livinkey.com/api/webhooks/bigtos/whatsapp?token=<BIGTOS_WEBHOOK_SECRET>`
4. **Mobile app**: run `flutter pub get` (new dependency `flutter_secure_storage`), then `flutter build appbundle`. Version bumped to 1.1.0+7.
5. Deploy backend + admin + website together (admin/app use the new download-token and error-code responses).

## Backend
- Shared auth core: session tokens only via `Authorization` header; `?token=` accepted only for 5‑minute, GET‑only *download* tokens (`POST /api/download-token/{admin|tenant|guest}`).
- `must_change_password` tokens can only call change‑password/validate (admin + tenant) – no more OTP bypass.
- Every request re-checks the account still exists/is active (60 s cache); DB hiccups return 503, never a false logout.
- Machine-readable auth error codes (`TOKEN_EXPIRED`, `TOKEN_INVALID`, `ACCOUNT_DISABLED`, …) so clients log out only when a session truly ended.
- Brute-force protection: per-account lockouts for login and OTP (5 wrong OTPs wipes the OTP), plus IP rate limits (API, auth, public, webhooks). Cryptographically secure OTPs and temporary passwords.
- Password policy (8+, letter+number) for admin, tenant, guest; no more account enumeration on OTP/forgot-password.
- Payments: Cashfree webhook signature (HMAC + timestamp) and Razorpay webhook-secret verification **before** any DB work; gateway amount must match the transaction; fixed Cashfree notify/return URLs.
- Bigtos webhook is protected by a shared secret (`BIGTOS_WEBHOOK_SECRET`); raw payloads no longer stored.
- CORS restricted to livinkey.com / www / admin (+ `CORS_ORIGINS`); helmet; tokens redacted from logs.
- Uploads: images + PDF only, magic-byte verified; friendly size errors.
- Internal/SQL error text is never returned to clients; graceful shutdown; larger DB pool; startup config warnings.
- Emails: broken `/tenant-maintenance` & `/tenant-notifications` links (they pointed at the API host) and phone-only `phonepe://` buttons replaced with working links/instructions; fake `pay.upi.in` link removed. All URLs come from `utils/links.js`.

## Admin panel & website
- ~90 more user-text interpolations escaped (stored XSS), session no longer ends on a mere 403 or wrong "current password", downloads use short-lived tokens, Subresource Integrity on CDN assets, website moved off Bootstrap 5.3.0‑alpha3.

## Mobile app (tenant + guest)
- **Session**: token stored in the Android Keystore/iOS Keychain; user is signed out *only* when the server reports an expired/invalid/deactivated session (the 90‑day backend lifetime). Timeouts, offline, 5xx, 403 and wrong-password 401s never log out. GET requests auto-retry on flaky networks.
- **Logout**: one consistent, non-blocking logout everywhere (clears stack, works offline).
- **Realtime**: bill/home/maintenance/documents screens refresh silently on app resume, on push arrival, and (payments) every 40 s.
- **Payments**: itemised, labelled bill card (rent, electricity, maintenance, other charges + note, late fine, paid, balance, earlier dues, due date); UPI app chooser (PhonePe, Google Pay, Paytm, any UPI app); "Did your payment go through?" prompt on return; receipts/agreements open through short-lived links.
- Friendlier error text throughout, password rules match the server, text-scale clamping for all device sizes, smoother page transitions.
- Android: release minify/shrink + ProGuard rules, cleartext traffic off, backups off, signing falls back safely without key.properties. iOS: UPI schemes registered.

## Honest limits
- The app could not be compiled here (no Flutter SDK) – it was checked for syntax balance only. Run it, and test: login, forced password change, pay via UPI, receipt download, logout, airplane-mode behaviour.
- Backend was smoke-tested (auth, tokens, webhook rejection, CORS) but not against your live DB or gateways.
- I made targeted UX improvements, not a ground-up visual redesign of all 27k lines of app UI.
- Login/OTP lockouts are in-memory (fine for one server instance; use Redis if you scale out).

## Update: mobile tables + receipt signature editor
- Fixed the three-dots (more actions) menu: a CSS animation was overriding the menu position, throwing it off-screen (all devices).
- Every data table now becomes clean cards on phones (auto labels, first cell as title, checkbox top-right); tablets scroll inside the card.
- Tenant cards: avatar sits beside the name. Meter readings and Activity tables merge related fields into fewer columns.
- Receipt settings: signature can be uploaded or drawn, cropped to the exact receipt box shape, background removed (transparent PNG), ink colour chosen.
- Backend: receipt PDF prints PNG (with transparency) or JPEG signatures; no DB change needed.
