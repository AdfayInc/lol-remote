import { useEffect } from "preact/hooks";
import { loadItemSets, setEditor } from "../../state/itemSets.js";
import { ItemSetEditor } from "./ItemSetEditor.jsx";
import { ItemSetList } from "./ItemSetList.jsx";

export function ItemsTab() {
  const editing = !!setEditor.value;
  useEffect(() => {
    loadItemSets();
  }, []);
  useEffect(() => {
    document.getElementById("main").scrollTop = 0;
  }, [editing]);
  return editing ? <ItemSetEditor /> : <ItemSetList />;
}
