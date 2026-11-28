// Looks up who owns an IP address through RDAP, the public registry protocol
// (LACNIC for Uruguay). Free, no account, no key.

export type NetworkInfo = { network: string | null; range: string | null }

type RdapEntity = { vcardArray?: [string, [string, unknown, string, unknown][]]; entities?: RdapEntity[] }
type RdapResponse = { name?: string; handle?: string; startAddress?: string; endAddress?: string; entities?: RdapEntity[] }

const cache = new Map<string, NetworkInfo>()

const entityNames = (entities: RdapEntity[] = []): string[] =>
  entities.flatMap((entity) => {
    const fn = entity.vcardArray?.[1]?.find((field) => field[0] === 'fn')?.[3]
    return [...(typeof fn === 'string' ? [fn] : []), ...entityNames(entity.entities)]
  })

export const lookupNetwork = async (ip: string | null): Promise<NetworkInfo> => {
  const empty = { network: null, range: null }
  if (!ip) return empty
  const cached = cache.get(ip)
  if (cached) return cached

  try {
    const response = await fetch(`https://rdap.org/ip/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/rdap+json', 'User-Agent': 'order-form-analytics/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(4000)
    })
    if (!response.ok) return empty
    const data = (await response.json()) as RdapResponse
    const names = Array.from(new Set(entityNames(data.entities)))
    const info: NetworkInfo = {
      network: names.join(' | ').slice(0, 300) || data.name || null,
      range: data.startAddress && data.endAddress ? `${data.startAddress} - ${data.endAddress}` : (data.handle ?? null)
    }
    cache.set(ip, info)
    return info
  } catch {
    return empty
  }
}
