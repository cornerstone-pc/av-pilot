export function showOptions(
  select: HTMLSelectElement,
  options: { value: string; label: string; isDisabled: boolean }[],
  selected: string,
): void {
  select.replaceChildren(
    ...options.map(({ value, label, isDisabled }) => {
      const option = new Option(label, value);
      option.disabled = isDisabled;
      return option;
    }),
  );
  select.value = selected;
}
