// variant: "" (neutro) | "gold" | "hex" | "ban" | "danger" | "quiet"
export function Button({ variant = "", class: cls = "", children, ...rest }) {
  return (
    <button type="button" class={`cut btn ${variant} ${cls}`} {...rest}>
      {children}
    </button>
  );
}
