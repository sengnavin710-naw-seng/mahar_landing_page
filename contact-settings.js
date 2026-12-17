(function () {
  const platforms = {
    telegram: { name: "Telegram", icon: "assets/telegram.png", username: "https://t.me/" },
    facebook: { name: "Facebook", icon: "assets/facebook.png", username: "https://m.me/" },
    line: { name: "LINE", icon: "assets/line.png", username: "https://line.me/ti/p/~" },
  };

  function channelUrl(value, platform) {
    const input = String(value || "").trim();
    if (/^(tg|line|mailto|tel|fb-messenger|viber|whatsapp):[^\s]+$/i.test(input)) return input;
    if (!input || /\s/.test(input)) return "";
    let candidate = input;
    if (/^(?:www\.)?[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/i.test(input)) {
      candidate = "https://" + input;
    } else if (/^@[\w.-]+$/.test(input) && platforms[platform]) {
      candidate = platforms[platform].username + encodeURIComponent(input.slice(1));
    }
    if (!/^https?:\/\//i.test(candidate)) return "";
    try {
      const url = new URL(candidate);
      return url.hostname && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  function platformAction(meta, channels, platform) {
    const available = (channels || []).filter((channel) => channel?.enabled === true && channelUrl(channel.url, platform));
    const mode = ["direct", "picker"].includes(meta?.clickAction)
      ? meta.clickAction
      : available.length > 1 ? "picker" : "direct";
    return { available, mode, visible: meta?.enabled !== false && available.length > 0 };
  }

  window.ContactSettings = { platforms, channelUrl, platformAction };
})();
