/* Pulse Path lead API — configuration.
 *
 * Including this file (plus pulse-api.js) on a page IS the enable switch:
 * pages without these scripts (homepage, compare tools) stay inert demos.
 * Currently enabled on: landing-classic-blue.html only.
 *
 * Endpoint is zBuyer's internal AjaxServer (IIS/ASP.NET). CORS is open
 * (Access-Control-Allow-Origin: *) and no client secret is involved — the
 * Onboard apikey lives behind zBuyer's proxy. Safe to ship in page source.
 *
 * TESTING: submissions are attributed via the page URL that InitNewLead
 * receives (srcURL). Test links must carry  ?mid=56&affid=testing  so test
 * leads are marked as such — the client sends location.href automatically.
 */
window.PULSE_API_BASE = "https://legacy.zbuyer.com/lr/AjaxServer.aspx";

/* Mini path (?engaged=1), 2026-11-30: after the notes step the funnel ends
 * the RCS/SMS conversation that brought the person here (then tries to close
 * the window, else shows thankyou.html). The endpoint is not yet known (Besi /
 * ConvertAI side) - leave empty and nothing is posted. When set, the page
 * POSTs JSON {submissionID, phone, event: "lead-complete", at} to it
 * (sendBeacon / keepalive, fire-and-forget). */
window.RCS_END_URL = "";
