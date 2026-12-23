// Resource identity: (kind, sourceId) maps to one stable Resource.id.
// Modules never concatenate ids or pass fileId/noteId as resourceId.

import type { Resource, ResourceRegistry } from '../contracts/content'
import type { SharedDataPort } from './port'
import { draftOf } from './transactions.ts'

export function createResourceRegistry(port: SharedDataPort): ResourceRegistry {
  return {
    async ensureResource(ref, tx): Promise<Resource> {
      const slices = draftOf(tx, port)
      const existing = Object.values(slices.resources).find(
        (resource) => resource.kind === ref.kind && resource.sourceId === ref.sourceId
      )
      if (existing) return existing

      const now = port.now()
      const resource: Resource = {
        id: port.nextId(),
        kind: ref.kind,
        sourceId: ref.sourceId,
        title: ref.title ?? ref.sourceId,
        revision: '0',
        createdAt: now,
        updatedAt: now,
        availability: 'available'
      }
      if (tx) slices.resources[resource.id] = resource
      else port.write({ ...slices, resources: { ...slices.resources, [resource.id]: resource } })
      return resource
    },

    getResource(resourceId) {
      return port.read().resources[resourceId]
    }
  }
}
