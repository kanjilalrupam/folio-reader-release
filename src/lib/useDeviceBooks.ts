import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { getCachedBookIds } from './repository'

export function useDeviceBooks() {
  const [ids, setIds] = useState<Set<string>>(new Set())
  useEffect(() => {
    const subscription = liveQuery(getCachedBookIds).subscribe({
      next: setIds,
      error: () => setIds(new Set()),
    })
    return () => subscription.unsubscribe()
  }, [])
  return ids
}
