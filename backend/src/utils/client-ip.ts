import ipaddr from "ipaddr.js";

export function getIpKey(raw: string): string {
  const address = ipaddr.process(raw);

  if (address.kind() === "ipv4") {
    return `ipv4:${address.toString()}`;
  }

  const prefix = address.toByteArray()
    .slice(0, 8)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

  return `ipv6:${prefix}/64`;
}