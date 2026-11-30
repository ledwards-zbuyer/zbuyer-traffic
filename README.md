# zBuyer Traffic

The zBuyer paid-traffic lead generation path, packaged as its own project: a
direct-response lander → 5-step lead funnel → homeowner cash value report,
wired to the real Pulse Path lead API. Extracted 2026-08-31 from
`ledwards-zbuyer/new-zbuyer` (where it was built and iterated; that repo's
`HANDOFF.md` and `CHAT.md` hold the full decision history).

## The path

1. **`index.html`** — DR lander (logo, hero, address box, legal line; `noindex`).
   Smarty US Autocomplete Pro on the address input; modal funnel locks in after
   the contact step (`<body data-dr>`): contact (PII + TCPA consent) → intent
   ("Tune your cash value") → notes ("Anything else we should know?", chip
   carousel with edge arrows) → "Access your report anytime" (SMS opt-in) →
   "You're all set!" (names the single matched member when there is one).
2. **`report-classic-blue.html`** — the cash value report the finale lands on.
   Estimate tray sits in-flow at the top until scroll, then sticky-pins;
   AVM + Cash estimates only (AI removed — REAPI covers ~98%).
3. **`report-intel-classic-blue.html`** — the linked Property Intelligence page.
4. **`terms-classic-blue.html` / `privacy-classic-blue.html`** — linked from
   every consent surface; privacy carries the anchored Do-Not-Sell section.

All funnel logic lives in `assets/lead-modal.js`; address resolution + z-param
prepop rescue chain in `assets/address-autocomplete.js`; the Pulse client in
`assets/pulse-api.js` (+ `pulse-config.js`). `FORM_DESIGNER.md` distills the
design principles behind every step — read it before changing the funnel.

## Run locally

```
python -m http.server 8741      # from the repo root
http://localhost:8741/?mid=56&affid=testing
```

`file://` will NOT work — the Smarty key is host-locked (no host header).

## Live integrations (what's real)

- **Pulse Path lead API** — `legacy.zbuyer.com/lr/AjaxServer.aspx`, CORS `*`,
  browser-callable, no backend needed. Canonical field names in the `F` table
  at the top of `pulse-api.js`. Gotcha: a dead submissionID returns HTTP
  **403** (docs claim 400). Test attribution: `?mid=56&affid=testing`.
- **Smarty autocomplete** — embedded website key in `assets/smarty-config.js`,
  **host-locked to `ledwards-zbuyer.github.io` / `zbuyer.com` / `localhost`**.
  Deploying on any other domain requires adding that host in the Smarty
  console (or a new embedded key). The secret Auth ID/Token pair must never
  appear in front-end code. Never put state/zip in the search text — state
  goes in `include_only_states`, zips are never sent.
- **Google Geocoding** — referrer-restricted key in `assets/google-config.js`,
  used only in the prepop rescue chain; same domain-allowlist caveat. Only
  street-level results (street_number + route) are accepted.
- **Street View hero** (`?zsv=1`) — currently OFF: `streetview-config.js`
  holds a placeholder. Re-enable = fresh key, restricted (referrers + Street
  View Static API only) BEFORE first use.
- **TrustedForm** — tagged consent on every consent surface; the exact
  displayed disclosure text is saved as `TCPATerms`.

## URL parameters

| Param | Effect |
|---|---|
| `mid` / `affid` | attribution (flows via srcURL) |
| `zstreet/zcity/zstate/zzipcode` | address prepop + silent Smarty→Google→Smarty resolution; unresolvable = blank box |
| `?terms=` | consent variants: default = Exclusive (no checkbox, pro named in the sentence); `maxsold` = 6-buyer roster; `inline` / `inline-maxsold` = explicit checkbox. Forcing a model is a DEMO switch (skips live GetContactOptInNames, records no opt-ins) |
| `?sms=0` | skip the Access-anytime step (4-step rail) |
| `?engaged=1` (+ `&ztf=Now|Soon|Eventually`, `&zreason=<text>`) | REDEFINED 2026-11-30 - the mini path: a link-verified address opens the contact form directly (address in a quiet line with an `edit` link that returns to the hero form, then back); the form carries the required timeframe chips unless `ztf` pre-answers them (then hidden, saved as SellingTimeFrame); the single submit fires AddressSubmitClicked, ContactFormDisplayed, name/phone/email, ContactFormSubmit, the TCPA text, the TrustedForm cert, OptInContactID per pro, SellingTimeFrame, WhySelling (= `zreason`, verbatim, when present), RealtorOpt=ok and SMSOptIn=true, then the optional notes step; its Continue saves the notes, finalizes, fires the RCS end hook (`window.RCS_END_URL` in pulse-config.js, empty until the endpoint exists), tries `window.close()` and otherwise lands on `thankyou.html` (View my report). Every other link keeps the original path unchanged. The 11-16 description of this flag (contact -> questions -> report) is superseded: |
| (11-16 note) | the short path: address → contact → timeframe/purpose/repairs → report. The questions step records `RealtorOpt=ok` and `SMSOptIn=true` itself (SMS number = the contact step's phone) and hands off through the finale interstitial; the notes, Access-anytime and all-set steps never show (2-step rail). Combine with `?mid=…&affid=…` for attribution |
| `?dnc=0` | remove the "Do not contact me" link |
| `?zsv=1` | Street View hero (off until a key exists) |
| `?debug=1` (report) | session dump: submissionID, saved fields, TrustedForm token |

## What's left to complete the path

- **Final legal language** — the consent wording differences between variants
  are placeholders pending counsel sign-off.
- **Production attribution** — replace `mid=56&affid=testing` with real
  campaign links.
- **Domain keys** — add the production serving domain to the Smarty embedded
  key and the Google key referrer list; mint a Street View key if that
  feature is wanted.
- **Report data** — report values/stats are demo; the address, phone notice,
  and session plumbing are real.

Live demo of this exact path (served from the source repo):
https://ledwards-zbuyer.github.io/new-zbuyer/mockups/landing-classic-blue.html?mid=56&affid=testing
