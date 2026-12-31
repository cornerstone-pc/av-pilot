export function resolveDeviceName(savedName: string, names: string[]): string {
  const [onlyName, ...otherNames] = names;
  const isKept = savedName === "" || names.includes(savedName);
  return isKept || onlyName === undefined || otherNames.length > 0 ? savedName : onlyName;
}
