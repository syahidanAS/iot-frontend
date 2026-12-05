let inFlightCatalogPromise: Promise<any[]> | null = null
const CATALOG_TTL_MS = 30_000

export const useDeviceCatalog = () => {
  const api = useApi()
  const catalog = useState<any[]>('device-catalog', () => [])
  const fetchedAt = useState<number>('device-catalog-at', () => 0)

  const fetchDeviceCatalog = async (force = false): Promise<any[]> => {
    const isFresh =
      catalog.value.length > 0 && Date.now() - fetchedAt.value < CATALOG_TTL_MS

    if (!force && isFresh) {
      return catalog.value
    }

    if (inFlightCatalogPromise) {
      return inFlightCatalogPromise
    }

    inFlightCatalogPromise = api<{ data?: any[] }>('automation/device-infos')
      .then((res) => {
        const list = res?.data || []
        catalog.value = list
        fetchedAt.value = Date.now()
        return list
      })
      .finally(() => {
        inFlightCatalogPromise = null
      })

    return inFlightCatalogPromise
  }

  const getCachedDevice = (id: string | number) =>
    catalog.value.find(d => String(d.id) === String(id)) ?? null

  return {
    catalog,
    fetchDeviceCatalog,
    getCachedDevice,
  }
}
