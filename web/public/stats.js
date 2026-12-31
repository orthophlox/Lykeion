// Dedicated document so the tag does not observe SPA navigation or editor interactions.
if (parent !== window && location.origin === "https://exarchivo.com" && !location.search && !location.hash) {
  const id = document.querySelector('meta[name="measurement"]').content;
  window.dataLayer = [];
  function tag() { window.dataLayer.push(arguments); }
  let started = false;
  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== parent) return;
    const section = event.data?.section;
    if (typeof section !== "string" || !/^(home|work|w|read|author|concepts|glossary|terms|dict|search|reading|parallel|dashboard)$/.test(section)) return;
    if (!started) {
      started = true;
      tag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
      tag("js", new Date());
      tag("config", id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: "none" });
      const script = document.createElement("script");
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
      script.async = true;
      document.head.append(script);
    }
    tag("event", "page_view", { send_to: id, page_location: location.origin + "/" + (section === "home" ? "" : section),
      page_title: "Ex ArchivO · " + section, page_referrer: "" });
  });
  parent.postMessage("stats-ready", location.origin);
}
