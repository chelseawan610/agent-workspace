(function () {
  const existing = localStorage.getItem("control_token");
  if (existing) {
    // ui.js checks connectivity. A proxy/network error must never erase credentials.
    return;
  }
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;inset:0;background:#f7f7f5eF;display:grid;place-items:center;z-index:20;padding:20px";
  box.innerHTML = '<form style="width:min(420px,100%);background:#fff;border:1px solid #e3e2dd;border-radius:12px;padding:22px;box-shadow:0 12px 40px #0001"><h2 style="margin:0 0 6px;font-size:18px">Connect to your Mac</h2><p style="color:#77766f;font-size:13px">Enter your control token. It is saved only in this browser.</p><input id="agent-token" type="password" placeholder="CONTROL_TOKEN" style="width:100%;padding:11px;border:1px solid #d3d1ca;border-radius:8px"><button style="width:100%;margin-top:10px;padding:11px;border:0;border-radius:8px;background:#2b2b29;color:#fff">Connect</button></form>';
  document.body.appendChild(box);
  box.querySelector("form").onsubmit = async function (event) {
    event.preventDefault();
    const value = box.querySelector("#agent-token").value.trim();
    if (!value) return;
    const message = box.querySelector("p");
    try {
      const response = await fetch("/api/health", { headers: { Authorization: `Bearer ${value}` }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        message.textContent = response.status === 401 ? "Invalid token. Check it and try again." : "Mac is temporarily unavailable. Please retry.";
        return;
      }
      localStorage.setItem("control_token", value);
      location.reload();
    } catch (_) { message.textContent = "Connection timed out. Please retry."; }
  };
})();
