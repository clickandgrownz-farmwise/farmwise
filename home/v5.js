(function () {
  document.documentElement.classList.add("js");
  var mb = document.querySelector(".menu-btn"), mn = document.getElementById("mnav");
  if (mb && mn) {
    mb.addEventListener("click", function () { var o = mn.classList.toggle("open"); mb.setAttribute("aria-expanded", o); });
    mn.addEventListener("click", function (e) { if (e.target.closest("a")) { mn.classList.remove("open"); mb.setAttribute("aria-expanded", "false"); } });
  }
  function $(id) { return document.getElementById(id); }
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var COST = {
    nz: ["NZ$1,000 to 4,500", "for one GAP audit in New Zealand, before the hours spent finding records.", "HortNZ, 2024"],
    au: ["A$32,866", "a year on compliance for the average Australian grower. 89% say it takes time from running the business.", "NFF Horticulture Compliance Survey, 2025"],
    us: ["Up to 6.8%", "of sales to meet the Produce Safety Rule, by the FDA’s estimate.", "USDA Economic Research Service, 2018"],
    uk: ["Spray records", "that are incomplete or inaccurate are one of the most common failures at a spray inspection.", "NFU"],
    other: ["15 to 20 days", "a year spent on audits by some growers.", "AUSVEG, 2025"]
  };
  function zone() {
    var tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    if (/^(Pacific\/Auckland|Pacific\/Chatham|NZ)/.test(tz)) return "nz";
    if (/^Australia\//.test(tz)) return "au";
    if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana|Kentucky|North_Dakota|Juneau|Sitka|Menominee|Adak|Nome|Metlakatla|Yakutat)|Pacific\/Honolulu|US\/)/.test(tz)) return "us";
    if (/^(Europe\/London|Europe\/Belfast|GB)/.test(tz)) return "uk";
    return "other";
  }
  /* count-up: every number in the figure climbs from zero, keeping commas and decimals */
  function countUp(el) {
    var text = el.textContent, parts = text.split(/(\d[\d,]*\.?\d*)/);
    if (reduce || parts.length < 2) return;
    var t0 = null, dur = 1400;
    function frame(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = parts.map(function (p, i) {
        if (i % 2 === 0) return p;
        var dec = (p.split(".")[1] || "").length, n = parseFloat(p.replace(/,/g, "")) * e;
        var s = n.toFixed(dec); return p.indexOf(",") > -1 ? Number(s).toLocaleString("en") : s;
      }).join("");
      if (k < 1) requestAnimationFrame(frame); else el.textContent = text;
    }
    requestAnimationFrame(frame);
  }
  var seen = false, big = $("cost-big");
  function setCost(k, animate) {
    var c = COST[k]; big.textContent = c[0]; $("cost-text").textContent = c[1]; $("cost-cite").textContent = c[2];
    document.querySelectorAll("[data-cc]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-cc") === k); });
    if (animate) countUp(big);
  }
  setCost(zone(), false);
  document.querySelectorAll("[data-cc]").forEach(function (b) { b.addEventListener("click", function () { setCost(b.getAttribute("data-cc"), true); }); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es, o) { es.forEach(function (e) { if (e.isIntersecting && !seen) { seen = true; countUp(big); o.disconnect(); } }); }, { threshold: 0.6 }).observe(big);
  }
  /* sliding panels: hover, focus or tap opens one panel */
  var items = [].slice.call(document.querySelectorAll(".sp"));
  function open(li) {
    items.forEach(function (x) { var on = x === li; x.classList.toggle("open", on); x.querySelector(".sp-tab").setAttribute("aria-expanded", on); });
  }
  items.forEach(function (li) {
    var b = li.querySelector(".sp-tab");
    b.addEventListener("click", function () { open(li); });
    b.addEventListener("focus", function () { open(li); });
    li.addEventListener("mouseenter", function () { if (window.matchMedia("(hover: hover)").matches) open(li); });
  });
})();
