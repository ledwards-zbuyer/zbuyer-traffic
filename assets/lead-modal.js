/* zBuyer lead-capture modal — opens after the hero address step.
 *
 * Step 2 (contact): name / phone / email + required "Open to selling?"
 *   intent chips (Now / Soon / Eventually) + TCPA consent.
 * Step 3 (allset): confirmation — a local expert will be in touch. No ask.
 * Step 4 (sms): optional — text the report link to their mobile.
 * The final buttons navigate to the demo report page. Vanilla JS, no deps.
 * ?engaged=1 (2026-11-16): contact -> questions -> report; the questions
 *   step records RealtorOpt and SMSOptIn itself (see ENGAGED below).
 * ?engaged=1 (REDEFINED 2026-11-30, the mini path): ONE submit. A link-verified address skips the hero and
 *   opens the contact form with the address in a quiet line above it (edit
 *   link returns to the hero form, then back here). The form carries the
 *   timeframe chips (required; &ztf=Now|Soon|Eventually pre-answers them and
 *   hides the chips). Submit fires every lifecycle field, then the
 *   optional additional-info (notes) step; its Continue saves the notes,
 *   finalizes, fires the RCS end hook, tries window.close() (works only where
 *   the host lets a script close the window) and otherwise lands on
 *   thankyou.html (View my report). See ONE below.
 */
(function () {
  var modal = document.getElementById("leadModal");
  var heroForm = document.querySelector(".hero .search");
  var addr = document.getElementById("addr");
  if (!modal || !heroForm || !addr) return;

  var REPORT_PAGE = "report-classic-blue.html"; // demo Cash Value Report page

  // Back from the report restores this page from the back/forward cache
  // exactly as it was left — mid-finale, an empty stage dot. Reload instead
  // so the funnel restarts cleanly (the Pulse submissionID survives in
  // sessionStorage, so it's still the same lead session).
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) window.location.reload();
  });

  var card = modal.querySelector(".lm-card");
  var screens = modal.querySelectorAll(".lm-screen");
  var form = document.getElementById("leadForm");
  var errEl = document.getElementById("leadErr");
  var nameEl = form.querySelector('[name="name"]');
  var phoneEl = document.getElementById("leadPhone");
  var emailEl = form.querySelector('[name="email"]');

  // "Open to selling?" intent chips — one-word continuum, one tap to answer.
  var chipsWrap = document.getElementById("intentChips");
  var chips = chipsWrap.querySelectorAll(".lm-chip");
  var intentValue = "";

  var lastFocus = null;

  // Direct-response landing pages set <body data-dr>: the backdrop there has
  // no data-close (click-off can't dismiss), and the X / Escape only work on
  // the contact step — the one carrying the consent terms.
  var DR = document.body.hasAttribute("data-dr");
  var xBtn = modal.querySelector(".lm-x");
  var current = "";

  // ---- Pulse lead API (only on wired pages — pulse-api.js precedes us
  // there; the homepage/compare tools don't load it and stay inert) ----
  var P = window.PulseAPI || null;
  var optInData = null; // cached GetContactOptInNames response
  function psave(fld, val) { if (P && val) P.save(fld, val); }
  // Canonical phone format is digits only (e.g. 7046927823).
  function phoneDigits(v) {
    var d = v.replace(/\D/g, "").slice(0, 10);
    return d.length === 10 ? d : "";
  }
  // SellingTimeFrame carries the chip's visible text (Now/Soon/Eventually/No).
  var intentLabel = "";

  // ?sms=0|off|no|false skips the Access-anytime (SMS) step — the flow goes
  // notes -> all-set directly, as in the automatic-texting era. Default: shown.
  var SMS_STEP = !/[?&]sms=(0|off|no|false)\b/i.test(window.location.search);
  // ?engaged=1|on|yes|true (Lucas 2026-11-16): the short path. The questions
  // step (timeframe + report purpose + repairs) is the last ask: it records
  // RealtorOpt=ok and SMSOptIn=true itself (the contact step's number is the
  // SMS number) and hands straight off to the report via the finale
  // interstitial. The notes, Access-anytime and all-set steps never show.
  // Flow: address -> contact -> questions -> report.
  var ENGAGED = /[?&]engaged=(1|on|yes|true)\b/i.test(window.location.search);
  // The mini path = ?engaged=1 (Lucas 2026-11-30: no new flag; the 11-16
  // contact -> questions -> report flow is replaced by this one-submit flow;
  // every other link keeps the original path untouched). Fields fired
  // at the single submit (the import sweep needs AddressSubmitClicked /
  // ContactFormSubmit and a Zip, the proc needs a RealtorOpt value, the
  // timeframe is required here): AddressSubmitClicked, ContactFormDisplayed,
  // name/phone/email, ContactFormSubmit, the TCPA text, the TrustedForm cert,
  // OptInContactID per named pro, SellingTimeFrame, RealtorOpt=ok and
  // SMSOptIn=true (the person already opted in to zBuyer's texts to get here;
  // the contact number is the SMS number). Then the optional notes step,
  // FinalizeLead, the RCS end hook, a window.close() attempt, thankyou.html.
  var ONE = ENGAGED;
  var THANKYOU_PAGE = "thankyou.html";
  // &ztf=Now|Soon|Eventually (case-insensitive) pre-answers the timeframe on
  // the mini path: SellingTimeFrame is saved at the contact submit and the
  // chips stay hidden; any other value (or none) shows the chips, required.
  var ZTF = (function () {
    var v = (new URLSearchParams(window.location.search).get("ztf") || "").trim().toLowerCase();
    return { now: "Now", soon: "Soon", eventually: "Eventually" }[v] || "";
  })();
  // &zreason=<text> (mini path only): saved verbatim as WhySelling on the
  // contact submit (the field the report-focus chip normally fills). Trimmed,
  // capped at 200 characters, nothing saved when absent.
  var ZREASON = (new URLSearchParams(window.location.search).get("zreason") || "").trim().slice(0, 200);
  // ?dnc=0|off|no|false hides the all-set step's "Do not contact me" link.
  // Default: shown. remove(), not [hidden] — .lm-final .lm-nothanks sets
  // display:block, which would override the hidden attribute.
  if (/[?&]dnc=(0|off|no|false)\b/i.test(window.location.search)) {
    var ncLink = document.getElementById("noContact");
    if (ncLink) ncLink.remove();
  }

  // Legal rail below the fold: "Step x of N" + dots (N = dot count in the
  // markup). The zbeat interstitial isn't a step — it keeps the previous
  // reading.
  var STEP_NUM = ONE
    ? { contact: 1, special: 2 }
    : ENGAGED
    ? { contact: 1, questions: 2 }
    : SMS_STEP
      ? { contact: 1, questions: 2, special: 3, textreport: 4, allset: 5 }
      : { contact: 1, questions: 2, special: 3, allset: 4 };
  var progText = modal.querySelector(".lm-prog-text");
  var progDots = modal.querySelectorAll(".lm-prog-dot");
  // The rail carries 5 dots in the markup; drop the ones the flow never reaches.
  var STEP_COUNT = ONE ? 2 : (ENGAGED ? 2 : (SMS_STEP ? 5 : 4));
  while (progDots.length > STEP_COUNT) {
    progDots[progDots.length - 1].remove();
    progDots = modal.querySelectorAll(".lm-prog-dot");
  }
  function show(name) {
    current = name;
    screens.forEach(function (s) { s.hidden = s.getAttribute("data-screen") !== name; });
    if (DR && xBtn) xBtn.hidden = name !== "contact";
    var n = STEP_NUM[name];
    if (n && progText) {
      progText.textContent = "Step " + n + " of " + progDots.length;
      progDots.forEach(function (d, i) { d.classList.toggle("on", i < n); });
    }
    // The overlay is the scroll surface (legal rail below the fold) —
    // every step change starts back at the card.
    modal.scrollTop = 0;
  }
  function open() {
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    show("contact");
    // Focus the dialog (not an input) so the mobile keyboard doesn't pop up.
    if (card) card.focus();
  }
  // Z-beat interstitial: one-shot logo dance between steps. The final step
  // (SMS -> report) exits directly, per design.
  var zbeat = modal.querySelector(".lm-zbeat");
  var beatSeq = 0; // stale-timer guard: only the latest beat's timer may act
  function runZBeat(target) {
    if (!zbeat) { show(target); if (card) card.focus(); return; }
    var my = ++beatSeq;
    show("zbeat");
    zbeat.classList.remove("run", "run-full");
    void zbeat.offsetWidth; // restart the one-shot on every transition
    zbeat.classList.add("run");
    setTimeout(function () { if (my === beatSeq) { show(target); if (card) card.focus(); } }, 1650);
  }
  // Finale before the report: full cycle (in, hold, back out), no caption
  // (Lucas 2026-07-27: just the animation), then hand off — FinalizeLead
  // runs underneath it.
  function runZBeatFinale(cb) {
    if (!zbeat) { cb(); return; }
    var my = ++beatSeq;
    show("zbeat");
    zbeat.classList.remove("run", "run-full");
    void zbeat.offsetWidth;
    zbeat.classList.add("run-full");
    setTimeout(function () { if (my === beatSeq) cb(); }, 3350);
  }

  function close() {
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // ---- progressive phone formatting: (123) 456-7890 ----
  function formatPhone(v) {
    var d = v.replace(/\D/g, "").slice(0, 10);
    var a = d.slice(0, 3), b = d.slice(3, 6), c = d.slice(6, 10);
    if (d.length > 6) return "(" + a + ") " + b + "-" + c;
    if (d.length > 3) return "(" + a + ") " + b;
    if (d.length > 0) return "(" + a;
    return "";
  }
  phoneEl.addEventListener("input", function () {
    phoneEl.value = formatPhone(phoneEl.value);
    phoneEl.classList.remove("invalid");
    errEl.hidden = true;
  });
  [nameEl, emailEl].forEach(function (el) {
    el.addEventListener("input", function () { el.classList.remove("invalid"); errEl.hidden = true; });
  });

  // ---- terms variants (?terms=maxsold / inline / inline-maxsold) ----
  // compare-terms.html links here with each variant so the disclosure can
  // be previewed under each sale model and consent UI. Two axes:
  //   sale model — markup carries the Exclusive default (single pro);
  //     maxsold swaps in the 6-buyer worst case + plural consent language.
  //   consent UI — default is the classic implicit paragraph; inline
  //     rebuilds it in first person behind an explicit checkbox (below).
  // Placeholder copy pending final legal language.
  // The recipient names live INSIDE the consent sentence (2026-07-30) —
  // this span carries them in the default variant; the standalone matched
  // line only returns when the API renders per-pro checkboxes.
  var consPros = modal.querySelector(".lm-cons-pros");

  // Forcing a sale model is a DEMO switch: the 6-buyer roster must stay on
  // screen, so the live GetContactOptInNames render is skipped below.
  var FORCED_MAXSOLD = /[?&]terms=(inline-)?maxsold\b/.test(window.location.search);
  var MAXSOLD_ROSTER = "Betty Alexander (Sotheby's Realty); Mariam Chesterfield (Berkshire Hathaway); Denall Johnson (Fave Realty); Bradley Thompson (eXp Realty); Ester Grant (Luxury King Realty); John Taylor Tent (Next Level Acquisitions LLC)";
  if (FORCED_MAXSOLD) {
    var matchedEl = modal.querySelector(".lm-matched");
    if (matchedEl) matchedEl.innerHTML = "<b>Matched real estate pros:</b> <b class=\"lm-names\">" + MAXSOLD_ROSTER + "</b>";
    if (consPros) consPros.textContent = MAXSOLD_ROSTER;
  }

  // ---- inline-consent variant (?terms=inline / inline-maxsold) ----
  // Alternative TCPA presentation: the disclosure collapses to one
  // first-person paragraph ("I agree to receive…") with the matched pro
  // names inline and an oversized checkbox floated top-left so the text
  // wraps around it. The whole box is a tap target (links exempt) and
  // Continue requires the check. Runs after the maxsold swap so the
  // names it lifts from .lm-matched already reflect the sale model.
  var termsBox = null, termsCheck = null, inlinePros = null;
  if (/[?&]terms=inline(-maxsold)?\b/.test(window.location.search)) {
    termsBox = modal.querySelector(".lm-disclosure");
    var mInl = termsBox.querySelector(".lm-matched");
    var cInl = termsBox.querySelector(".lm-consent");
    // The standalone matched line folds into the sentence (it returns only
    // if GetContactOptInNames renders per-pro checkboxes — see below).
    var mLbl = mInl.querySelector("b");
    var proNames = mInl.textContent.replace(mLbl ? mLbl.textContent : "", "").replace(/\s+/g, " ").trim();
    mInl.hidden = true;
    termsBox.classList.add("lm-inline");
    // TrustedForm tagged consent survives the rebuild: the checkbox is the
    // opt-in control, and the same advertiser/method/waiver spans as the
    // default paragraph are re-applied here.
    cInl.innerHTML =
      '<input type="checkbox" class="lm-check" data-tf-element-role="consent-opt-in" aria-label="I agree to receive calls, texts, and emails as described in the terms">' +
      'By checking this box, I agree to receive <span data-tf-element-role="contact-method">calls, texts, and emails</span> from' +
      ' <span data-tf-element-role="consent-advertiser-name" id="consAdvertiser">zBuyer and <span class="lm-inline-pros"></span></span>,' +
      ' including marketing and AI-generated messages about my property at the number I provided.' +
      ' <span data-tf-element-role="consent-grantor-waived-regulated-technologies">These may use an autodialer or an artificial, prerecorded, or AI-generated voice</span>, <span data-tf-element-role="consent-grantor-waived-dnc">even if my' +
      ' number is on a Do Not Call list</span>. This is my express written consent, and <span data-tf-element-role="consent-grantor-waived-purchase-condition">I understand consent' +
      ' is not a condition of purchase.</span>' +
      ' <span class="lm-carrier">Msg frequency varies. Msg &amp; data rates may apply.</span>';
    termsCheck = cInl.querySelector(".lm-check");
    inlinePros = cInl.querySelector(".lm-inline-pros");
    inlinePros.textContent = proNames;

    var syncTerms = function () {
      termsBox.classList.toggle("checked", termsCheck.checked);
      if (termsCheck.checked) { termsBox.classList.remove("invalid"); errEl.hidden = true; }
    };
    termsCheck.addEventListener("change", syncTerms);
    // Tapping anywhere in the box toggles the check — except the links
    // (and the per-pro opt-in rows when the API renders those).
    termsBox.addEventListener("click", function (e) {
      if (e.target.closest("a, .lm-check, .lm-optin")) return;
      termsCheck.checked = !termsCheck.checked;
      syncTerms();
    });
  }

  // ---- z-param contact prefill (email/SMS landing links) ----
  // e.g. ?zfname=Alex&zlastname=Smith&zphone=6238805511&zemail=alex@gmail.com
  var qp = new URLSearchParams(window.location.search);
  if (qp.get("zfname") || qp.get("zlastname")) {
    nameEl.value = ((qp.get("zfname") || "") + " " + (qp.get("zlastname") || "")).trim();
  }
  if (qp.get("zphone")) phoneEl.value = formatPhone(qp.get("zphone"));
  if (qp.get("zemail")) emailEl.value = qp.get("zemail");

  // ---- Pulse partial-lead capture (docs: send on blur, not per keystroke) ----
  if (P) {
    nameEl.addEventListener("blur", function () { psave(P.F.name, nameEl.value.trim()); });
    phoneEl.addEventListener("blur", function () { psave(P.F.phone, phoneDigits(phoneEl.value)); });
    emailEl.addEventListener("blur", function () { psave(P.F.email, emailEl.value.trim()); });

    // Live matched pros from GetContactOptInNames (cached once per session —
    // the API returns different sets per call). Falls back silently to the
    // hard-coded disclosure names if the call fails. Skipped entirely when a
    // sale model is forced via ?terms= (demo previews keep their roster; no
    // opt-in contacts are recorded for those sessions either).
    if (!FORCED_MAXSOLD) P.getOptInContacts().then(function (d) {
      if (!d || !d.contactOptInNames || !d.contactOptInNames.length) return;
      optInData = d;
      // Record exactly which contact set this user was shown.
      psave(P.F.contactOptInNames, JSON.stringify(d.contactOptInNames));
      psave(P.F.contactOptInNamesRender, d.renderAsCheckboxes ? "True" : "False");
      var box = modal.querySelector(".lm-matched");
      if (!box) return;
      var namesStr = d.contactOptInNames.map(function (c) {
        return c.displayName + (c.displayCompany ? " (" + c.displayCompany + ")" : "");
      }).join("; ");
      var label = d.contactOptInNames.length > 1 ? "Matched real estate pros:" : "Matched real estate pro:";
      box.innerHTML = "";
      var b = document.createElement("b");
      b.textContent = label;
      box.appendChild(b);
      if (d.renderAsCheckboxes) {
        // TrustedForm 1:1 tagging: selectable advertisers use the NUMBERED
        // input/name pairs, and the sentence's generic advertiser span must
        // drop its role (it reads "the pros selected above", not a name).
        var advSpan = document.getElementById("consAdvertiser");
        if (advSpan) advSpan.removeAttribute("data-tf-element-role");
        d.contactOptInNames.forEach(function (c, i) {
          var row = document.createElement("label");
          row.className = "lm-optin";
          var cb = document.createElement("input");
          cb.type = "checkbox";
          cb.value = c.contactID;
          cb.checked = !!c.preSelected;
          cb.setAttribute("data-tf-element-role", "consent-opted-advertiser-input-" + (i + 1));
          row.appendChild(cb);
          var nm = document.createElement("b");
          nm.className = "lm-names";
          nm.setAttribute("data-tf-element-role", "consent-opted-advertiser-name-" + (i + 1));
          nm.textContent = c.displayName + (c.displayCompany ? " (" + c.displayCompany + ")" : "");
          row.appendChild(nm);
          box.appendChild(row);
        });
      } else {
        box.appendChild(document.createTextNode(" "));
        var names = document.createElement("b");
        names.className = "lm-names";
        names.textContent = namesStr;
        box.appendChild(names);
      }
      // The live names belong inside the consent sentence — default variant
      // (.lm-cons-pros) and inline variant (.lm-inline-pros) alike. The
      // standalone list only shows when the API renders per-pro checkboxes
      // (then it IS the selection UI and the sentence points at it).
      box.hidden = !d.renderAsCheckboxes;
      var inSentence = d.renderAsCheckboxes ? "the real estate pros selected above" : namesStr;
      if (consPros) consPros.textContent = inSentence;
      if (inlinePros) inlinePros.textContent = inSentence;
      // All-set line: a single matched member gets named; any other case
      // (multiple pros, no data, forced demo) keeps the static "A local expert".
      var who = document.getElementById("allsetWho");
      if (who && d.contactOptInNames.length === 1 && d.contactOptInNames[0].displayName)
        who.textContent = d.contactOptInNames[0].displayName;
    });
  }

  // ---- one-submit path: the timeframe chips live on the contact form ----
  var addrLine = document.getElementById("lmAddr");
  var addrTxt = document.getElementById("lmAddrTxt");
  var addrEdit = document.getElementById("lmAddrEdit");
  var editing = false; // the edit link was used: the next verified address returns here
  if (ONE) {
    var intentLabelEl = document.getElementById("intentLabel");
    var holder = document.createElement("div");
    holder.className = "lm-intent";
    if (intentLabelEl) holder.appendChild(intentLabelEl);
    holder.appendChild(chipsWrap);
    // Above the consent box: the ask comes before the terms, as on the questions step.
    var disclosureEl = form.querySelector(".lm-disclosure");
    form.insertBefore(holder, disclosureEl || form.querySelector(".lm-cta"));
    if (ZTF) {
      // Pre-answered from the link: select the matching chip for the record,
      // hide the ask, and let the submit save it as SellingTimeFrame.
      chips.forEach(function (c) {
        var hit = c.textContent.trim().toLowerCase() === ZTF.toLowerCase();
        c.classList.toggle("sel", hit);
        c.setAttribute("aria-checked", hit ? "true" : "false");
        if (hit) { intentValue = c.getAttribute("data-val") || ZTF.toLowerCase(); intentLabel = ZTF; }
      });
      if (!intentValue) { intentValue = ZTF.toLowerCase(); intentLabel = ZTF; }
      holder.hidden = true; holder.style.display = "none"; // the .lm-intent display rule would override [hidden]
      if (P) psave(P.F.sellingTimeFrame, ZTF);
    }
    if (addrLine) addrLine.hidden = false;
    // No close X on the one-form path (Lucas 2026-11-30): the form is the whole
    // ask; Escape stays inert here too.
    if (xBtn) { xBtn.remove(); xBtn = null; }
    // The single CTA reads "Request Cash Value" (counsel's wording, as on the live path); the consent sentence and
    // the terms line name the same word. Text nodes only - the TrustedForm
    // role spans inside the consent paragraph stay intact.
    var cta = form.querySelector(".lm-cta");
    if (cta) cta.innerHTML = "Request Cash Value &rarr;";
    var renameClick = function (root) {
      if (!root) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false), n;
      while ((n = walker.nextNode())) {
        if (n.nodeValue.indexOf("Continue") !== -1) n.nodeValue = n.nodeValue.replace(/“Continue,”/g, "“Request Cash Value,”").replace(/\bContinue\b/g, "Request Cash Value");
      }
    };
    renameClick(form.querySelector(".lm-consent"));
    renameClick(form.querySelector(".lm-agree"));
    // The terms line stays on ONE line: no wrapping, and the font shrinks (to a
    // floor) until the sentence fits the card - re-measured on open and resize.
    var agreeEl = form.querySelector(".lm-agree");
    var fitAgree = function () {
      if (!agreeEl || modal.hidden) return;
      agreeEl.classList.add("lm-agree-one");
      var size = 11.5;
      agreeEl.style.fontSize = size + "px";
      while (agreeEl.scrollWidth > agreeEl.clientWidth && size > 8.5) { size -= 0.25; agreeEl.style.fontSize = size + "px"; }
    };
    window.addEventListener("resize", fitAgree);
    document.addEventListener("zb:address", function () { setTimeout(fitAgree, 0); });
    heroForm.addEventListener("submit", function () { setTimeout(fitAgree, 0); });
    var setAddrLine = function (street, sec) {
      // Two lines: the street, then city, state ZIP (one line when no second part).
      if (!addrTxt) return;
      addrTxt.textContent = "";
      var s1 = document.createElement("span"); s1.className = "lm-addr-street"; s1.textContent = street;
      addrTxt.appendChild(s1);
      if (sec) { var s2 = document.createElement("span"); s2.className = "lm-addr-sec"; s2.textContent = sec; addrTxt.appendChild(s2); }
    };
    // A verified address (prepop chain, manual pick, Google fallback) opens the
    // contact form directly - the hero's CTA is never the gate on this path.
    document.addEventListener("zb:address", function (e) {
      var d = (e && e.detail) || {};
      setAddrLine(d.street || addr.value.trim(), d.sec || "");
      if (modal.hidden) {
        if (P) { psave(P.F.addressSubmitClicked, "true"); psave(P.F.contactFormDisplayed, "true"); }
        openLoading(open);
      }
      editing = false;
    });
    // No usable address on the link: the hero form stays, as today.
    document.addEventListener("zb:address-none", function () { editing = false; });
    if (addrEdit) addrEdit.addEventListener("click", function (e) {
      e.preventDefault();
      editing = true;
      close();
      // Re-open the hero box for typing: the picked chip's own click does that.
      var pick = heroForm.querySelector(".picked");
      if (pick && !pick.hidden) pick.click(); else addr.focus();
      window.scrollTo(0, 0);
    });
  }

  // ---- intent chips ----
  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      intentValue = chip.getAttribute("data-val");
      intentLabel = chip.textContent.trim();
      if (P) psave(P.F.sellingTimeFrame, intentLabel);
      chips.forEach(function (c) {
        c.classList.toggle("sel", c === chip);
        c.setAttribute("aria-checked", c === chip ? "true" : "false");
      });
      chipsWrap.classList.remove("invalid");
      errEl.hidden = true;
      if (qErr) qErr.hidden = true;
    });
  });

  // ---- questions step (Tune your report): focus chips + repairs slider ----
  // Report-focus chips are optional — no validation, saved on tap.
  var qErr = document.getElementById("qErr");
  var focusWrap = document.getElementById("focusChips");
  var focusLabel = "";
  if (focusWrap) {
    // "Both" ships pre-selected (visible default — continuing past it is an
    // answer); the markup's .sel chip seeds the value.
    var preFocus = focusWrap.querySelector(".lm-chip.sel");
    if (preFocus) focusLabel = preFocus.textContent.trim();
    focusWrap.querySelectorAll(".lm-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        focusLabel = chip.textContent.trim();
        focusWrap.querySelectorAll(".lm-chip").forEach(function (c) {
          c.classList.toggle("sel", c === chip);
          c.setAttribute("aria-checked", c === chip ? "true" : "false");
        });
        if (P) psave(P.F.whySelling, focusLabel);
      });
    });
  }

  // Repairs slider: wedge fills to the dial; the default (untouched) state
  // sends nothing — "No repairs" is only data once the user actually says so.
  // Display is iconic (sparkle = move-in ready, then 1-4 hammers); the text
  // labels live on as aria-valuetext and as the RepairsNeeded field value.
  var REPAIR_LABELS = ["No repairs — move-in ready", "A few touch-ups", "Some repairs", "Several repairs", "Major repairs", "A full remodel"];
  var HAMMER_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M5.245 8.07l2.83-2.827 14.14 14.142-2.828 2.828z"/><path d="M12.317 1l5.657 5.656-2.83 2.83-5.654-5.66z"/><path d="M3.825 9.485l5.657 5.657-2.828 2.828-5.657-5.657z"/></svg>';
  // Gold, not gray: luminance (not hue) carries the "shiny" read, so it
  // stays bright for colorblind users too.
  var SPARKLE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#F5A623" d="M12 2.5l2.2 6.7L21 11.4l-6.8 2.2L12 20.3l-2.2-6.7L3 11.4l6.8-2.2z"/><path fill="#FFC957" d="M19.2 2l.8 2.3 2.3.8-2.3.8-.8 2.3-.8-2.3-2.3-.8 2.3-.8z"/><path fill="#FFD98A" d="M5.6 16.8l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6z"/></svg>';
  var repairsSlider = document.getElementById("repairsSlider");
  var repairsTouched = false;
  if (repairsSlider) {
    var repairsWedge = document.getElementById("repairsWedge");
    var repairsVal = document.getElementById("repairsVal");
    var repairsDial = document.getElementById("repairsDial");
    // The track has 21 positions (0-20) so dragging feels smooth; display
    // and data bucket into 6 levels: the sparkle is strictly ZERO, then
    // hammers equal the level (1-5). The LEFT axis text is live — "none"
    // in hammer blue at rest, then the level's label; at max it hides and
    // the right edge ("a full remodel") takes the highlight instead.
    var repairLevel = function () { return Math.round(parseInt(repairsSlider.value, 10) / 4); };
    var repairsLo = document.getElementById("repairsLo");
    var repairsHi = document.getElementById("repairsHi");
    var paintWedge = function () {
      var v = parseInt(repairsSlider.value, 10);
      var frac = v / 20;
      var lvl = repairLevel();
      repairsVal.innerHTML = lvl === 0 ? SPARKLE_SVG : new Array(lvl + 1).join(HAMMER_SVG);
      if (repairsLo && repairsHi) {
        var maxed = lvl === REPAIR_LABELS.length - 1;
        // visibility (not display): space-between must keep the right edge put
        repairsLo.style.visibility = maxed ? "hidden" : "visible";
        repairsLo.textContent = lvl === 0 ? "none" : REPAIR_LABELS[lvl].toLowerCase();
        repairsHi.classList.toggle("on", maxed);
      }
      repairsVal.classList.toggle("zero", lvl === 0);
      repairsSlider.setAttribute("aria-valuetext", REPAIR_LABELS[lvl]);
      // Our own dial (the native thumb is invisible — iOS ignores custom
      // thumb geometry): center travels [8px, width-8px], the wedge's ends.
      if (repairsDial) repairsDial.style.left = "calc(" + (frac * 100) + "% - " + (frac * 16) + "px)";
      var p = frac * 100;
      repairsWedge.style.background = v === 0
        ? "linear-gradient(90deg,#E4EAF3 0%,#E4EAF3 100%)"
        : "linear-gradient(90deg,#7FC4FF 0%,#1D4FD7 " + p + "%,#E4EAF3 " + p + "%,#E4EAF3 100%)";
    };
    paintWedge(); // position the dial at the default stop on load
    repairsSlider.addEventListener("input", function () { repairsTouched = true; paintWedge(); });
    repairsSlider.addEventListener("change", function () {
      repairsTouched = true;
      paintWedge();
      if (P) psave(P.F.repairsNeeded, REPAIR_LABELS[repairLevel()]);
    });

    // Pointer events drive the control directly — iOS accepts taps on an
    // appearance:none range input but won't track drags (drag capture
    // belongs to the native thumb we removed). The input is pointer-inert
    // (CSS) and kept for keyboard/screen readers.
    var wedgeBox = repairsWedge.parentNode; // .lm-wedge
    var dragging = false;
    var setFromX = function (clientX) {
      var r = wedgeBox.getBoundingClientRect();
      var frac = (clientX - r.left - 8) / (r.width - 16);
      frac = Math.max(0, Math.min(1, frac));
      var v = String(Math.round(frac * 20));
      if (v !== repairsSlider.value) {
        repairsSlider.value = v;
        repairsTouched = true;
        paintWedge();
      }
    };
    wedgeBox.addEventListener("pointerdown", function (e) {
      dragging = true;
      if (wedgeBox.setPointerCapture) { try { wedgeBox.setPointerCapture(e.pointerId); } catch (err) {} }
      setFromX(e.clientX);
      e.preventDefault();
    });
    wedgeBox.addEventListener("pointermove", function (e) { if (dragging) setFromX(e.clientX); });
    var endDrag = function () {
      if (!dragging) return;
      dragging = false;
      repairsSlider.dispatchEvent(new Event("change")); // commits the RepairsNeeded save
    };
    wedgeBox.addEventListener("pointerup", endDrag);
    wedgeBox.addEventListener("pointercancel", endDrag);
  }

  var qContinue = document.getElementById("qContinue");
  if (qContinue) {
    qContinue.addEventListener("click", function () {
      if (!intentValue) {
        chipsWrap.classList.add("invalid");
        qErr.textContent = "Please tell us if you’re open to selling.";
        qErr.hidden = false;
        // Shake the chips + bounce the message in — restartable on every
        // repeat tap (remove class, force reflow, re-add).
        chipsWrap.classList.remove("shake");
        qErr.classList.remove("pop");
        void chipsWrap.offsetWidth;
        chipsWrap.classList.add("shake");
        qErr.classList.add("pop");
        return;
      }
      qErr.hidden = true;
      if (P) {
        psave(P.F.sellingTimeFrame, intentLabel || intentValue);
        if (focusLabel) psave(P.F.whySelling, focusLabel);
        if (repairsTouched) psave(P.F.repairsNeeded, REPAIR_LABELS[repairLevel()]);
      }
      if (ENGAGED) {
        // Short path: this step stands in for the all-set (RealtorOpt) and
        // Access-anytime (SMSOptIn) steps. Same values those steps record;
        // the SMS number is the contact step's phone, already saved there.
        if (P) { psave(P.F.realtorOpt, "ok"); psave(P.F.smsOptIn, "true"); }
        try { sessionStorage.removeItem("zbNoText"); } catch (e) {}
        goToReport();
        return;
      }
      runZBeat("special");
    });
  }

  // ---- open on hero submit (require an address first) ----

  // ---- Address submit -> loading beat -> contact form (Lucas 2026-12-03) ----
  // ISA's InitNewLead runs at page load (Besi) and the form must not open before its submissionID is
  // here: a session without one loses every later save. The hero tap shows the Z beat with a caption
  // that walks through what is being fetched, holds a minimum beat so a fast answer never flickers,
  // and opens the contact step the moment the session exists. The last line holds (no looping back),
  // a slow line appears after 12 s, and the beat keeps breathing until the id arrives. ?zbwait=ms
  // holds the loader for a preview.
  var LOAD_MIN_MS = 1400, LOAD_LINE_MS = 1500;
  var LOAD_LINES = ["Locating your property\u2026", "Pulling the property record\u2026", "Checking recent sales nearby\u2026", "Matching local experts\u2026", "Preparing your report\u2026"];
  var LOAD_SLOW = "Still working \u2014 thanks for your patience\u2026";
  var zbeatCap = modal.querySelector(".lm-zbeat-cap");
  var loadingNow = false;
  function openLoading(done) {
    if (loadingNow) return;
    loadingNow = true;
    var started = Date.now(), idx = 0, shown = "";
    var previewMs = Number((new URLSearchParams(window.location.search)).get("zbwait") || 0);
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    if (zbeat) {
      show("zbeat");
      zbeat.classList.remove("run", "run-full", "loading");
      void zbeat.offsetWidth;
      zbeat.classList.add("run", "loading");
    }
    if (card) card.focus();
    var sel = window.zbSelectedAddress || null;
    var street = (sel && (sel.street || sel.street_line)) || addr.value.trim();
    function setCap(t) {
      if (!zbeatCap || t === shown) return;
      shown = t;
      zbeatCap.classList.add("fade");
      setTimeout(function () { zbeatCap.textContent = t; zbeatCap.classList.remove("fade"); }, 220);
    }
    if (zbeatCap) { zbeatCap.hidden = false; zbeatCap.textContent = shown = (street ? "Locating " + street + "\u2026" : LOAD_LINES[0]); }
    var capTimer = setInterval(function () {
      idx++;
      var elapsed = Date.now() - started;
      if (elapsed > 12000) setCap(LOAD_SLOW);
      else setCap(LOAD_LINES[Math.min(idx, LOAD_LINES.length - 1)]);
    }, LOAD_LINE_MS);
    var minWait = new Promise(function (r) { setTimeout(r, Math.max(LOAD_MIN_MS, previewMs)); });
    var session = (P && P.waitForSession) ? P.waitForSession() : Promise.resolve("");
    Promise.all([session, minWait]).then(function () {
      clearInterval(capTimer);
      if (zbeat) zbeat.classList.remove("loading");
      if (zbeatCap) { zbeatCap.hidden = true; zbeatCap.textContent = ""; shown = ""; }
      loadingNow = false;
      done();
    });
  }
  heroForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!addr.value.trim()) { addr.focus(); return; }
    // Structured Smarty picks save their components from address-autocomplete;
    // a raw typed address still reaches the partial lead as the street field.
    if (P && !window.zbSelectedAddress) psave(P.F.street, addr.value.trim());
    if (P) { psave(P.F.addressSubmitClicked, "true"); psave(P.F.contactFormDisplayed, "true"); }
    openLoading(open);
  });

  // ---- close / back ----
  modal.querySelectorAll("[data-close]").forEach(function (el) { el.addEventListener("click", close); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !modal.hidden && !ONE && (!DR || current === "contact")) close();
  });
  var backBtn = modal.querySelector("[data-back]");
  // (textPhone is initialized below; clicks only happen after init)
  if (backBtn) backBtn.addEventListener("click", function () { show(SMS_STEP && textPhone ? "textreport" : "special"); });

  // ---- contact step -> advance to report step ----
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = nameEl.value.trim();
    var digits = phoneEl.value.replace(/\D/g, "");
    var email = emailEl.value.trim();

    [nameEl, phoneEl, emailEl].forEach(function (el) { el.classList.remove("invalid"); });

    var err = "", bad = null;
    if (!name) { err = "Please enter your name."; bad = nameEl; }
    else if (digits.length < 10) { err = "Please enter a valid phone number."; bad = phoneEl; }
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err = "Please enter a valid email address."; bad = emailEl; }
    else if (termsCheck && !termsCheck.checked) { err = "Please check the box to agree to the terms."; bad = termsBox; }
    else if (ONE && !intentValue) { err = "Please tell us if you\u2019re open to selling."; bad = chipsWrap; }

    if (err) {
      bad.classList.add("invalid");
      errEl.textContent = err; errEl.hidden = false;
      if (bad === termsBox || bad === chipsWrap) {
        // Same treatment as the intent chips: shake the whole box and
        // bounce the message in — restartable on every repeat tap.
        bad.classList.remove("shake");
        errEl.classList.remove("pop");
        void bad.offsetWidth;
        bad.classList.add("shake");
        errEl.classList.add("pop");
      } else {
        errEl.classList.remove("pop");
      }
      return;
    }
    errEl.hidden = true;

    // Ensure every contact field reaches the partial lead even if a blur
    // never fired (autofill, z-param prefill), plus the submit-time record:
    // lifecycle flag, the exact TCPA text displayed, the TrustedForm cert
    // (their script fills a hidden xxTrustedFormCertUrl input when present),
    // and the contact opt-ins. (ListedQuestion is deliberately NOT sent from
    // the client - Lucas 2026-09-14; listed status comes from property data.)
    if (P) {
      psave(P.F.name, name);
      psave(P.F.phone, phoneDigits(phoneEl.value));
      psave(P.F.email, email);
      psave(P.F.contactFormSubmit, "true");
      // In the inline variant the matched line is hidden (names live in the
      // consent sentence) — record only what was actually displayed.
      var mEl = modal.querySelector(".lm-matched"), cEl = modal.querySelector(".lm-consent"),
          aEl = modal.querySelector(".lm-agree");
      psave(P.F.tcpaTerms, (((mEl && !mEl.hidden) ? mEl.textContent : "") + " " + (cEl ? cEl.textContent : "") + " " + (aEl ? aEl.textContent : "")).replace(/\s+/g, " ").trim());
      // FieldValue is the BARE cert token (Lucas 2026-07-30) — the server
      // rebuilds https://cert.trustedform.com/<token> for the Retain claim.
      var tf = document.getElementsByName("xxTrustedFormCertUrl")[0];
      if (tf && tf.value) psave(P.F.tfCertURL, tf.value.split("/").pop());
      if (optInData) {
        if (optInData.renderAsCheckboxes) {
          modal.querySelectorAll(".lm-optin input:checked").forEach(function (cb) {
            psave(P.F.optInContact, cb.value);
          });
        } else {
          // Static disclosure list: every named contact is part of the deal.
          optInData.contactOptInNames.forEach(function (c) {
            psave(P.F.optInContact, c.contactID);
          });
        }
      }
      if (ONE) {
        // The one submit stands in for the hero CTA, the questions step, the
        // all-set (RealtorOpt) step and the Access-anytime (SMSOptIn) step.
        psave(P.F.addressSubmitClicked, "true");
        psave(P.F.contactFormDisplayed, "true");
        if (!window.zbSelectedAddress && addr.value.trim()) psave(P.F.street, addr.value.trim());
        psave(P.F.sellingTimeFrame, intentLabel || intentValue);
        if (ZREASON) psave(P.F.whySelling, ZREASON);
        psave(P.F.realtorOpt, "ok");
        psave(P.F.smsOptIn, "true");
        try { sessionStorage.removeItem("zbNoText"); } catch (e2) {}
      }
    }

    // One-submit path: everything has fired; the optional notes step is next.
    if (ONE) { runZBeat("special"); return; }
    runZBeat("questions");
  });

  // One-submit path, after the notes step: FinalizeLead under the short beat,
  // the RCS end hook, then try to close the in-app window the RCS/SMS link
  // opened. window.close() only works where the host lets a script close the
  // window (a tab the link opened with no history, on Chrome; never a Chrome
  // Custom Tab or the iOS in-app Safari view) - so the thank-you page is the
  // fallback, reached if the window is still here 400 ms later.
  function endRcsSession() {
    var url = window.RCS_END_URL;
    if (!url) return;
    var snap = {}, sid = "";
    try { snap = JSON.parse(sessionStorage.getItem("pulseFields") || "{}"); sid = sessionStorage.getItem("pulseSID") || ""; } catch (e) {}
    var body = JSON.stringify({ submissionID: sid, phone: snap.phone || "", event: "lead-complete", at: new Date().toISOString() });
    try {
      if (navigator.sendBeacon) { navigator.sendBeacon(url, new Blob([body], { type: "application/json" })); return; }
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  function closeOrThankYou() {
    var done = false;
    function nav() { if (!done) { done = true; window.location.href = THANKYOU_PAGE; } }
    endRcsSession();
    try { window.close(); } catch (e) {}
    setTimeout(nav, 400);
  }
  // Short beat with a callback (Lucas 2026-12-01: after the additional-info
  // submit on the mini path use the shorter animation, not the full finale).
  function runZBeatShort(cb) {
    if (!zbeat) { cb(); return; }
    var my = ++beatSeq;
    show("zbeat");
    zbeat.classList.remove("run", "run-full");
    void zbeat.offsetWidth;
    zbeat.classList.add("run");
    setTimeout(function () { if (my === beatSeq) cb(); }, 1650);
  }
  function finishOne() {
    if (zbeat) {
      if (P) P.finalize();
      runZBeatShort(closeOrThankYou);
    } else if (P) {
      P.finalize().then(closeOrThankYou, closeOrThankYou);
      setTimeout(closeOrThankYou, 2500);
    } else {
      closeOrThankYou();
    }
  }

  // ---- Access-anytime step: text the report link, before the all-set step ----
  // Prefilled with the contact step's phone; "Text my Report" needs 10
  // digits and records SMSOptIn=true (+ the possibly-corrected number).
  // The no-thanks link records SMSOptIn=false and flags the session so the
  // report page's "we texted you" notice stays hidden.
  var textPhone = document.getElementById("textPhone");
  var textErr = document.getElementById("textErr");
  var textOpt = null; // null until the step is answered
  if (textPhone) {
    textPhone.addEventListener("input", function () {
      textPhone.value = formatPhone(textPhone.value);
      textPhone.classList.remove("invalid");
      if (textErr) textErr.hidden = true;
    });
    document.getElementById("textReport").addEventListener("click", function () {
      var d = phoneDigits(textPhone.value);
      if (!d) {
        textPhone.classList.add("invalid");
        textErr.textContent = "Please enter a valid mobile number.";
        textErr.hidden = false;
        return;
      }
      textOpt = true;
      try { sessionStorage.removeItem("zbNoText"); } catch (e) {}
      if (P) { psave(P.F.phone, d); psave(P.F.smsOptIn, "true"); }
      runZBeat("allset");
    });
    document.getElementById("noText").addEventListener("click", function () {
      textOpt = false;
      try { sessionStorage.setItem("zbNoText", "1"); } catch (e) {}
      if (P) psave(P.F.smsOptIn, "false");
      runZBeat("allset");
    });
  }

  // ---- all-set (RealtorOpt) step: now the LAST step before the report ----
  document.getElementById("toSms").addEventListener("click", function () {
    // The all-set step is the RealtorOpt step in the lead record.
    if (P) psave(P.F.realtorOpt, "ok");
    goToReport();
  });
  // "Do not contact me": records DNC=true, fires NO RealtorOpt, still gets
  // the report. (Guarded: ?dnc=0 removes the element above.)
  var noContactBtn = document.getElementById("noContact");
  if (noContactBtn) noContactBtn.addEventListener("click", function () {
    if (P) psave(P.F.dnc, "true");
    goToReport();
  });

  // ---- SomethingSpecial step: free text + tap-to-add suggestion chips.
  // Obviously optional — one button, no validation; sends SomethingSpecial
  // only if the box carries anything. ----
  // FinalizeLead posts every collected field and returns pixel-tracking HTML
  // that the report page injects (stashed in sessionStorage across the
  // navigation). Never block the user on a slow/failed finalize: navigate
  // after 2.5s regardless.
  function goToReport() {
    var done = false;
    function nav() { if (!done) { done = true; window.location.href = REPORT_PAGE; } }
    if (zbeat) {
      if (P) P.finalize(); // resolves during the finale; pixel stored for the report page
      runZBeatFinale(nav);
    } else if (P) {
      P.finalize().then(nav, nav);
      setTimeout(nav, 2500);
    } else {
      nav();
    }
  }

  var specialText = document.getElementById("specialText");
  var specialChips = document.getElementById("specialChips");
  if (specialChips && specialText) {
    var syncChips = function () {
      specialChips.querySelectorAll(".sp-chip").forEach(function (c) {
        c.classList.toggle("sel", specialText.value.indexOf(c.textContent.trim()) !== -1);
      });
    };
    specialChips.querySelectorAll(".sp-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var t = chip.textContent.trim();
        if (specialText.value.indexOf(t) !== -1) return; // already in the box
        var cur = specialText.value.replace(/[\s,]+$/, "");
        specialText.value = cur ? cur + ", " + t : t;
        syncChips();
      });
    });
    specialText.addEventListener("input", syncChips);

    // Desktop: mouse-drag scrolls the chip carousel (touch already scrolls
    // natively and never fires these). A 6px threshold keeps plain clicks
    // working; after a real drag the click that follows mouseup is swallowed
    // so releasing on a chip doesn't add it.
    var dragX = null, dragScroll = 0, dragged = false;
    specialChips.addEventListener("mousedown", function (e) {
      dragX = e.clientX;
      dragScroll = specialChips.scrollLeft;
      dragged = false;
      e.preventDefault(); // no text-selection drag
    });
    window.addEventListener("mousemove", function (e) {
      if (dragX === null) return;
      var dx = e.clientX - dragX;
      if (Math.abs(dx) > 6) {
        dragged = true;
        specialChips.classList.add("dragging");
      }
      if (dragged) specialChips.scrollLeft = dragScroll - dx;
    });
    window.addEventListener("mouseup", function () {
      dragX = null;
      specialChips.classList.remove("dragging");
    });
    specialChips.addEventListener("click", function (e) {
      if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; }
    }, true);

    // Subtle edge arrows (2026-08-31): make the sideways overflow
    // discoverable — the right arrow shows while more chips hide to the
    // right, the left one once the user has pushed right. Clicking nudges
    // the carousel ~2/3 of a viewport. Pointer affordance only (aria-hidden,
    // untabbable): touch swipes, mouse drag, and keyboard tabbing already
    // scroll the carousel itself.
    (function () {
      if (!document.getElementById("sp-arrow-style")) {
        var st = document.createElement("style");
        st.id = "sp-arrow-style";
        st.textContent =
          ".sp-wrap{position:relative}" +
          ".sp-arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:2;width:26px;height:26px;border-radius:50%;border:1px solid #DCE4F0;background:rgba(255,255,255,.94);box-shadow:0 2px 8px rgba(20,35,61,.16);color:#5D6F93;display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;opacity:0;pointer-events:none;transition:opacity .25s}" +
          ".sp-arrow.on{opacity:1;pointer-events:auto}" +
          ".sp-arrow:hover{color:#14233D}" +
          ".sp-arrow svg{display:block}" +
          ".sp-arrow-l{left:2px}.sp-arrow-r{right:2px}" +
          "@media (prefers-reduced-motion:reduce){.sp-arrow{transition:none}}";
        document.head.appendChild(st);
      }
      var wrap = document.createElement("div");
      wrap.className = "sp-wrap";
      specialChips.parentNode.insertBefore(wrap, specialChips);
      wrap.appendChild(specialChips);
      function mkArrow(dir) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "sp-arrow sp-arrow-" + (dir < 0 ? "l" : "r");
        b.setAttribute("aria-hidden", "true");
        b.tabIndex = -1;
        b.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="' +
          (dir < 0 ? "M14.5 5l-7 7 7 7" : "M9.5 5l7 7-7 7") +
          '" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        b.addEventListener("click", function () {
          var instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          specialChips.scrollBy({ left: dir * Math.round(specialChips.clientWidth * 0.7), behavior: instant ? "auto" : "smooth" });
        });
        wrap.appendChild(b);
        return b;
      }
      var arrowL = mkArrow(-1), arrowR = mkArrow(1);
      function syncArrows() {
        var max = specialChips.scrollWidth - specialChips.clientWidth;
        arrowL.classList.toggle("on", specialChips.scrollLeft > 4);
        arrowR.classList.toggle("on", max > 4 && specialChips.scrollLeft < max - 4);
      }
      specialChips.addEventListener("scroll", syncArrows, { passive: true });
      window.addEventListener("resize", syncArrows);
      // the step starts [hidden] (zero widths) — re-measure when it shows
      var screenEl = specialChips.closest(".lm-screen");
      if (screenEl) new MutationObserver(syncArrows).observe(screenEl, { attributes: true, attributeFilter: ["hidden"] });
      syncArrows();
    })();
  }
  document.getElementById("viewReport").addEventListener("click", function () {
    if (P && specialText && specialText.value.trim()) {
      psave(P.F.somethingSpecial, specialText.value.trim());
    }
    if (ONE) { finishOne(); return; }
    // Access-anytime step opens with the contact step's number in place.
    if (textPhone && !textPhone.value) textPhone.value = phoneEl.value;
    runZBeat(SMS_STEP && textPhone ? "textreport" : "allset");
  });
})();
