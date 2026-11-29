import { render } from "preact";
import "./styles/index.css";
import { App } from "./app.jsx";
import { tapFeedback } from "./lib/device.js";
import { startRemote } from "./remote/transport.js";
import { startPolling } from "./state/poll.js";

render(<App />, document.getElementById("app"));
tapFeedback();

// En modo Internet hay que preparar antes la conexion cifrada; en Wi-Fi no hace nada.
startRemote()
  .catch(() => {})
  .then(startPolling);

if (import.meta.env.DEV) import("./dev/auto.js");
