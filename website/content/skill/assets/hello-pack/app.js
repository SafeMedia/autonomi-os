(async () => {
  const about = document.querySelector("#about");
  const button = document.querySelector("#count");
  const { os } = window;

  if (!os) {
    about.textContent = "Open this page as an app in Autonomi OS.";
    button.disabled = true;
    return;
  }

  const { appId, grants, name } = await os.ready;

  document.querySelector("#name").textContent = name;
  about.textContent = grants.storage
    ? `App ${appId}. Your clicks are kept on this computer.`
    : `App ${appId}. Storage is switched off, so your clicks are forgotten when the window closes.`;

  let clicks = Number(localStorage.getItem("clicks")) || 0;

  const show = () => {
    button.textContent = `Clicked ${clicks} ${clicks === 1 ? "time" : "times"}`;
    document.title = `${clicks} ${clicks === 1 ? "click" : "clicks"}`;
  };

  show();
  button.addEventListener("click", () => {
    clicks += 1;
    localStorage.setItem("clicks", String(clicks));
    show();
  });
})();
