import { Search } from "lucide-preact";

export function SearchField({ value, onInput, placeholder }) {
  return (
    <label class="cut field">
      <Search size={18} aria-hidden="true" />
      <input type="search" placeholder={placeholder} autocomplete="off" value={value} onInput={e => onInput(e.currentTarget.value)} />
    </label>
  );
}
