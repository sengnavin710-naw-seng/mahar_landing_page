(function () {
  const minSpeed = 20;
  const maxSpeed = 150;
  const speed = (value) => Math.max(minSpeed, Math.min(maxSpeed, Math.round((Number(value) || 60) / 5) * 5));

  function fileName(src) {
    if (!src || src.startsWith("data:")) return "";
    const path = src.split(/[?#]/)[0];
    try { return decodeURIComponent(path).split("/").pop(); }
    catch { return path.split("/").pop(); }
  }

  function read(content) {
    const current = content.leagueTicker;
    const originals = content.leagues || {};
    const entries = Array.isArray(current?.logos)
      ? current.logos.filter(Boolean).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      : originals.items || [];
    return {
      speedPxPerSec: speed(current?.speedPxPerSec ?? originals.speed),
      direction: current?.direction === "right" ? "right" : "left",
      pauseOnHover: current?.pauseOnHover !== false,
      infiniteLoop: current?.infiniteLoop !== false,
      logos: entries.filter(Boolean).map((item, order) => {
        const imageUrl = item.imageUrl ?? item.src ?? "";
        return {
          id: item.id || "league-" + order,
          name: item.name ?? item.alt ?? "",
          fileName: item.fileName ?? fileName(imageUrl),
          heightPx: Number(item.heightPx) || null,
          imageUrl,
          visible: (item.visible ?? item.enabled) !== false,
          order,
        };
      }),
    };
  }

  window.LeagueTickerSettings = { read, minSpeed, maxSpeed, speed };
})();
