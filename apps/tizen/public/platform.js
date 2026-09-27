// Chromium 56 lacks padStart; the app only uses short positive padding.
if (!String.prototype.padStart) {
  String.prototype.padStart = function (length, pad) {
    var result = String(this),
      fill = pad === undefined ? " " : String(pad);
    if (!fill) return result;
    while (result.length < length) result = fill + result;
    return result.length > length && String(this).length < length
      ? result.slice(-length)
      : result;
  };
}
// Load Samsung's local runtime only in a widget; browser preview stays offline.
function startNova() {
  var appScript = document.createElement("script");
  appScript.src = "app.js";
  document.body.appendChild(appScript);
}
if (typeof tizen !== "undefined") {
  var samsungRuntime = document.createElement("script");
  samsungRuntime.src = "$WEBAPIS/webapis/webapis.js";
  samsungRuntime.onload = startNova;
  samsungRuntime.onerror = function () {
    document.getElementById("app").textContent =
      "Samsung runtime unavailable. Restart the application.";
  };
  document.head.appendChild(samsungRuntime);
} else startNova();
