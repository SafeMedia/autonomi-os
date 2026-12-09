/* eslint-disable typescript/no-unsafe-call, typescript/no-unsafe-member-access, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const STATE_KEY = "kiwiirc";
  const TITLE = "IRC";
  const SERVERS = [
    ["Libera.Chat", "web.libera.chat/webirc/websocket/"],
    ["ErgoTestnet", "testnet.ergo.chat/webirc"],
    ["InspIRCd Testnet", "testnet.inspircd.org", 8097],
  ];

  const networkConfig = (nickName) => {
    const nick = `${nickName}${[9, 9, 9, 9]
      .map((x) => Math.floor(Math.random() * x))
      .join("")}`;

    return {
      networks: SERVERS.map(([name, server, port = 443], index) => ({
        buffers: [{ enabled: true, name: "*", settings: {} }],
        connection: {
          direct: true,
          encoding: "utf8",
          nick,
          port,
          server,
          tls: true,
        },
        id: index + 1,
        name,
        settings: { show_raw_caps: false },
      })),
    };
  };

  try {
    if (!window.localStorage.getItem(STATE_KEY)) {
      window.localStorage.setItem(
        STATE_KEY,
        JSON.stringify(networkConfig("Guest"))
      );
    }
  } catch (error) {
    console.error("[kiwi-irc] could not seed the saved networks", error);
  }

  const { kiwi } = window;

  if (!kiwi || typeof kiwi.on !== "function") return;

  const channels = new Set();
  const updateTitle = () => {
    document.title =
      channels.size === 0 ? TITLE : `${TITLE} - ${[...channels].join(", ")}`;
  };
  const channelName = (channel, network) =>
    `${String((channel && channel.channel) || "")}/${String(
      (network && network.name) || ""
    )}`;

  kiwi.on("irc.join", (channel, network) => {
    channels.add(channelName(channel, network));
    updateTitle();
  });
  kiwi.on("irc.part", (channel, network) => {
    channels.delete(channelName(channel, network));
    updateTitle();
  });
})();
