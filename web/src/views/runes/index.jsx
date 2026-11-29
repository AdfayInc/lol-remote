import { useEffect } from "preact/hooks";
import { editor, loadPages } from "../../state/runes.js";
import { RuneEditor } from "./RuneEditor.jsx";
import { RunePages } from "./RunePages.jsx";

export function RunesTab() {
  const editing = !!editor.value;
  useEffect(() => {
    loadPages();
  }, []);
  useEffect(() => {
    document.getElementById("main").scrollTop = 0;
  }, [editing]);
  return editing ? <RuneEditor /> : <RunePages />;
}
