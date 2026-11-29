import { render } from "preact";
import "./styles/index.css";
import { App } from "./app.jsx";
import { tapFeedback } from "./lib/device.js";
import { startPolling } from "./state/poll.js";

render(<App />, document.getElementById("app"));
startPolling();
tapFeedback();

if (import.meta.env.DEV) import("./dev/auto.js");
