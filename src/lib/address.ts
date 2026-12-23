import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from "node:dns";
import { BlockList, isIP } from "node:net";
import { privateNetworkAllowed } from "../config.js";

/**
 * The server opens addresses that come from the user and, through redirects
 * and DNS, from the sites themselves. A public page must not be able to send
 * it to the router, to another program on this machine or to a cloud metadata
 * address, so everything that is not public internet is refused.
 */
const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  // "::/96" covers loopback and the old IPv4-compatible form; 64:ff9b:: and 2002:: embed IPv4 addresses.
  ["::", 96], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001:db8::", 32], ["2002::", 16],
  ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
] as const) blocked.addSubnet(net, bits, "ipv6");

export class PrivateAddressError extends Error {
  constructor() {
    super("Esse endereço é da rede interna. Para liberar, inicie o Vigil com VIGIL_ALLOW_PRIVATE=1");
    this.name = "PrivateAddressError";
  }
}

export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip);
  if (!version) return true;
  // BlockList already matches ::ffff:a.b.c.d against the IPv4 rules.
  return blocked.check(ip, version === 4 ? "ipv4" : "ipv6");
}

/** For hosts written as an IP, which never reach the DNS lookup below. */
export function assertPublicUrl(url: URL): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Use uma URL http ou https");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !privateNetworkAllowed() && isPrivateAddress(host)) throw new PrivateAddressError();
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * DNS lookup handed to the socket. The addresses checked here are the ones
 * the connection uses, so a name that resolves differently the second time
 * (DNS rebinding) gains nothing.
 */
export function guardedLookup(hostname: string, options: LookupOptions, callback: LookupCallback): void {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, []);
    if (!privateNetworkAllowed() && addresses.some((a) => isPrivateAddress(a.address))) {
      return callback(new PrivateAddressError(), []);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}
